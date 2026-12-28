// The game's panel on an Adafruit Circuit Playground Express: the board's hardware round panel.h, which holds all it does.
// Pins: Adafruit's variant for this board (samd 1.7.17, variants/circuitplay) and its Circuit Playground library (1.12.0).
#include <Adafruit_FreeTouch.h>
#include <Adafruit_NeoPixel.h>
#include <Wire.h>

#include "panel.h"

using namespace pupitre;

const int PIN_LEFT = 4, PIN_RIGHT = 5, PIN_SWITCH = 7, PIN_PIXELS = 8, PIN_AMPLIFIER = 11, PIN_RED = 13;
const int PIN_LIGHT = A8;
const uint8_t LIS3DH = 0x19;  // the accelerometer, on the board's inner bus

Panel panel;
Inputs now_;
Adafruit_NeoPixel ring(LEDS, PIN_PIXELS, NEO_GRB + NEO_KHZ800);
Adafruit_FreeTouch pads[7] = {
    {A1, OVERSAMPLE_4, RESISTOR_50K, FREQ_MODE_NONE}, {A2, OVERSAMPLE_4, RESISTOR_50K, FREQ_MODE_NONE},
    {A3, OVERSAMPLE_4, RESISTOR_50K, FREQ_MODE_NONE}, {A4, OVERSAMPLE_4, RESISTOR_50K, FREQ_MODE_NONE},
    {A5, OVERSAMPLE_4, RESISTOR_50K, FREQ_MODE_NONE}, {A6, OVERSAMPLE_4, RESISTOR_50K, FREQ_MODE_NONE},
    {A7, OVERSAMPLE_4, RESISTOR_50K, FREQ_MODE_NONE}};
int32_t rest16[7];  // each pad's reading with no finger on it, ×16
uint8_t shown[LEDS * 3];

void send(const char *line) {
  if (!Serial.dtr()) return;
  // (in one write: a reader gone deaf costs one time-out, then nothing — USBCore.cpp LastTransmitTimedOut)
  char b[LINE_MAX_ + 10];
  int n = snprintf(b, sizeof b, "%s\n", line);
  Serial.write((const uint8_t *)b, n);
}

bool lisWrite(uint8_t reg, uint8_t v) {
  Wire1.beginTransmission(LIS3DH);
  Wire1.write(reg);
  Wire1.write(v);
  return Wire1.endTransmission() == 0;
}

void readTilt() {
  Wire1.beginTransmission(LIS3DH);
  Wire1.write(0x28 | 0x80);
  if (Wire1.endTransmission() != 0 || Wire1.requestFrom(LIS3DH, (uint8_t)6) != 6) return;
  int16_t v[3];
  for (int i = 0; i < 3; i++) {
    uint8_t lo = Wire1.read();
    v[i] = (int16_t)(lo | (Wire1.read() << 8));
  }
  // (±2 g over 16 bits, in hundredths, half of each new reading taken)
  now_.ax = (now_.ax + v[0] / 164) / 2;
  now_.ay = (now_.ay + v[1] / 164) / 2;
  now_.az = (now_.az + v[2] / 164) / 2;
}

/** A pad touched: well over its own rest, which follows the room slowly while no finger is there. */
void readPad(int i) {
  int32_t v = pads[i].measure();
  panel.raw[i] = (uint16_t)v;
  int32_t base = rest16[i] / 16;
  uint8_t bit = (uint8_t)(1 << i);
  bool was = now_.touch & bit;
  bool is = v > base + (was ? 60 : 110);
  now_.touch = is ? (now_.touch | bit) : (now_.touch & ~bit);
  if (!is) rest16[i] += (v * 16 - rest16[i]) / 32;
}

// ---- the sound: a sine from the converter, sixteen thousand times a second, only while one is asked
volatile uint32_t phase, stride, left_, length_;
const int8_t SINE[32] = {0,  6,  12, 17, 22, 26, 29, 31, 32, 31, 29,  26,  22,  17,  12,  6,
                         0, -6, -12, -17, -22, -26, -29, -31, -32, -31, -29, -26, -22, -17, -12, -6};

void TC5_Handler() {
  TC5->COUNT16.INTFLAG.reg = TC_INTFLAG_MC0;
  if (!left_) return;
  left_--;
  phase += stride;
  // (in and out softly: no click)
  uint32_t in = length_ - left_, k = left_ < in ? left_ : in;
  if (k > 128) k = 128;
  DAC->DATA.reg = (uint16_t)(512 + ((int32_t)SINE[phase >> 27] * 5 * (int32_t)k) / 128);
}

void soundSetup() {
  pinMode(PIN_AMPLIFIER, OUTPUT);
  digitalWrite(PIN_AMPLIFIER, LOW);
  analogWriteResolution(10);
  analogWrite(A0, 512);
  GCLK->CLKCTRL.reg = GCLK_CLKCTRL_CLKEN | GCLK_CLKCTRL_GEN_GCLK0 | GCLK_CLKCTRL_ID(GCM_TC4_TC5);
  while (GCLK->STATUS.bit.SYNCBUSY) {}
  TC5->COUNT16.CTRLA.reg = TC_CTRLA_SWRST;
  while (TC5->COUNT16.CTRLA.bit.SWRST) {}
  TC5->COUNT16.CTRLA.reg = TC_CTRLA_MODE_COUNT16 | TC_CTRLA_WAVEGEN_MFRQ | TC_CTRLA_PRESCALER_DIV1;
  TC5->COUNT16.CC[0].reg = 48000000 / 16000 - 1;
  while (TC5->COUNT16.STATUS.bit.SYNCBUSY) {}
  TC5->COUNT16.INTENSET.reg = TC_INTENSET_MC0;
  NVIC_SetPriority(TC5_IRQn, 2);
  NVIC_EnableIRQ(TC5_IRQn);
}

void soundStep() {
  static bool on = false;
  if (panel.toneAsked) {
    panel.toneAsked = false;
    noInterrupts();
    left_ = length_ = 0;
    if (panel.toneMs) {
      stride = (uint32_t)(((uint64_t)panel.toneHz << 32) / 16000);
      phase = 0;
      length_ = left_ = 16 * (uint32_t)panel.toneMs;
    }
    interrupts();
    if (panel.toneMs && !on) {
      on = true;
      digitalWrite(PIN_AMPLIFIER, HIGH);
      TC5->COUNT16.CTRLA.reg |= TC_CTRLA_ENABLE;
      while (TC5->COUNT16.STATUS.bit.SYNCBUSY) {}
    }
  }
  if (on && !left_) {
    on = false;
    TC5->COUNT16.CTRLA.reg &= ~TC_CTRLA_ENABLE;
    while (TC5->COUNT16.STATUS.bit.SYNCBUSY) {}
    digitalWrite(PIN_AMPLIFIER, LOW);
  }
}

void setup() {
  pinMode(PIN_LEFT, INPUT_PULLDOWN);
  pinMode(PIN_RIGHT, INPUT_PULLDOWN);
  pinMode(PIN_SWITCH, INPUT_PULLUP);
  pinMode(PIN_RED, OUTPUT);
  ring.begin();
  ring.show();
  soundSetup();
  Wire1.begin();
  Wire1.setClock(400000);
  lisWrite(0x20, 0x57);  // a hundred readings a second, the three axes
  lisWrite(0x23, 0x88);  // ±2 g, high resolution, both bytes of one reading
  for (int i = 0; i < 7; i++) {
    pads[i].begin();
    int32_t sum = 0;
    for (int k = 0; k < 16; k++) sum += pads[i].measure();
    rest16[i] = sum;
  }
  Serial.begin(115200);
  // the chip's own number, its first sixteen digits (SAMD21 datasheet, « Serial Number »)
  char id[17];
  snprintf(id, sizeof id, "%08lx%08lx", (unsigned long)*(volatile uint32_t *)0x0080A00C, (unsigned long)*(volatile uint32_t *)0x0080A040);
  panel.begin(id, millis());
}

void loop() {
  static uint32_t tiltAt = 0, lightAt = 0, padAt = 0, pixelAt = 0;
  static int pad = 0;
  uint32_t t = millis();
  panel.port(Serial.dtr(), t);
  for (int n = 0; n < 256 && Serial.available(); n++) panel.receive((char)Serial.read(), t, send);

  now_.buttons = (digitalRead(PIN_LEFT) ? 1 : 0) | (digitalRead(PIN_RIGHT) ? 2 : 0);
  now_.left = digitalRead(PIN_SWITCH) ? 1 : 0;
  if (t - padAt >= 2) {  // (one pad a turn: the seven in 14 ms)
    padAt = t;
    readPad(pad);
    pad = (pad + 1) % 7;
  }
  if (t - tiltAt >= 10) {
    tiltAt = t;
    readTilt();
  }
  if (t - lightAt >= 50) {
    lightAt = t;
    now_.light = (uint8_t)(analogRead(PIN_LIGHT) >> 2);
  }
  panel.step(t, now_, send);
  soundStep();
  digitalWrite(PIN_RED, panel.link == LIVE);

  if (t - pixelAt >= 12) {
    pixelAt = t;
    uint8_t p[LEDS * 3];
    panel.pixels(t, p);
    if (memcmp(p, shown, sizeof p) != 0) {
      memcpy(shown, p, sizeof p);
      for (int i = 0; i < LEDS; i++) ring.setPixelColor(i, p[i * 3], p[i * 3 + 1], p[i * 3 + 2]);
      ring.show();
    }
  }
}
