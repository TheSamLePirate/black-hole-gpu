// The game's panel on an Adafruit Circuit Playground Express (docs/PLAN-PUPITRE-CPX.md): its protocol, what it shows, what it sends.
//
// Pure: no Arduino, no clock, no pin — the time and the board's readings come in, lines and pixels go out. So the very same code runs on the
// board (pupitre.ino) and on the computer (host/panel-host.cpp), and its twin in the game (src/pupitre/board.ts) is held to it line for
// line and pixel for pixel by tests/pupitre-board.test.ts. A change here: change the twin, then `sh devices/circuit-playground/build.sh`.
//
// A line: `>TYPE field field*CC` and a newline; CC the CRC-8 (polynomial 0x07) of what lies between `>` and `*`, two hex digits.
//   board → game  H protocol name version id          who it is: once a second until the game answers
//                 S buttons touch left ax ay az light bad   its state (hundredths of g): at once on a change, else twice a second
//                 V v1…v7                             the touch pads' raw readings (asked by D)
//   game → board  G protocol                          the game is there
//                 F 60 hex digits                     the ten colours
//                 C brightness auto tilt              0…255 · follow the light · send the tilt twenty times a second
//                 T hertz milliseconds                a short sound
//                 D                                   diagnosis
//                 Z                                   the game leaves
#pragma once
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

namespace pupitre {

const int PROTOCOL = 1;
const char *const NAME = "pupitre-cpx";
const char *const VERSION = "1.0.0";

const int LEDS = 10;
const int LINE_MAX_ = 95;          // a line's longest, `>` to its checksum
const uint32_t SILENCE_MS = 2000;  // the game mute this long: it is gone
const uint32_t LOST_MS = 3000;     // how long the board says so
const uint32_t HELLO_MS = 1000;
const uint32_t BEAT_MS = 500;
const uint32_t TILT_MS = 50;
const uint32_t FADE_MS = 60;       // from one frame to the next
const uint32_t ACK_MS = 160;       // a finger's white answer, given by the board itself
const uint32_t ACK_GAP_MS = 350;   // never more than three a second at one place
const uint32_t SETTLE_MS = 20;     // a contact's bounces
const int32_t LIGHT_CAP = 2300;    // the ten together, of 7650: under 200 mA

// where each lies, the USB socket up: right and up, 127 the ring's radius (0 beside the socket on the left, then round by the left)
const int8_t LED_X[LEDS] = {-63, -110, -127, -110, -63, 63, 110, 127, 110, 63};
const int8_t LED_Y[LEDS] = {110, 63, 0, -63, -110, -110, -63, 0, 63, 110};

// the light beside each contact: A, B, then A1 to A7
const int CONTACTS = 9;
const uint8_t BESIDE[CONTACTS] = {2, 7, 6, 7, 8, 1, 2, 3, 4};

const int HUES = 8;
const uint8_t HUE[HUES][3] = {{150, 60, 255}, {40, 110, 255}, {0, 200, 220}, {40, 220, 90},
                              {255, 150, 20}, {255, 190, 110}, {255, 80, 140}, {220, 220, 255}};
const int SCENES = 4;  // the ring · a breath · a spirit level · a lamp

struct Inputs {
  uint8_t buttons;  // 1 A · 2 B
  uint8_t touch;    // 1 A1 … 64 A7
  uint8_t left;     // the switch to the left
  int16_t ax, ay, az;
  uint8_t light;
};

enum Link { IDLE = 0, LIVE = 1, LOST = 2 };

inline uint8_t crc8(const char *s, int n) {
  uint8_t c = 0;
  for (int i = 0; i < n; i++) {
    c ^= (uint8_t)s[i];
    for (int b = 0; b < 8; b++) c = (c & 0x80) ? (uint8_t)((c << 1) ^ 0x07) : (uint8_t)(c << 1);
  }
  return c;
}

inline int hexOf(char c) {
  if (c >= '0' && c <= '9') return c - '0';
  if (c >= 'a' && c <= 'f') return c - 'a' + 10;
  return -1;
}

/** 0 → 255 → 0 over `period`. */
inline int32_t triangle(uint32_t t, uint32_t period) {
  int32_t x = (int32_t)(((t % period) * 510) / period);
  return x <= 255 ? x : 510 - x;
}

inline int32_t clamp(int32_t x, int32_t a, int32_t b) { return x < a ? a : x > b ? b : x; }

typedef void (*Send)(const char *line);

class Panel {
 public:
  Link link = IDLE;
  uint8_t bright = 40, autoLight = 1, tilt = 0;
  uint8_t bad = 0;
  uint8_t scene = 0, hue = 0;
  // a sound asked for: taken by the board, then cleared
  uint16_t toneHz = 0, toneMs = 0;
  bool toneAsked = false;
  // the touch pads' raw readings, for D
  uint16_t raw[7] = {0, 0, 0, 0, 0, 0, 0};

  void begin(const char *boardId, uint32_t now) {
    strncpy(id, boardId, sizeof(id) - 1);
    id[sizeof(id) - 1] = 0;
    lastHello = now - HELLO_MS;
    for (int i = 0; i < CONTACTS; i++) {
      settledAt[i] = now - SETTLE_MS;
      ackAt[i] = now - ACK_GAP_MS;
    }
  }

  /** The port opened (its reader is there) or closed. */
  void port(bool isOpen, uint32_t now) {
    if (isOpen == open) return;
    open = isOpen;
    length = 0;
    over = false;
    lastHello = now - HELLO_MS;
    if (!isOpen) leave();
  }

  void receive(char c, uint32_t now, Send send) {
    if (c == '\r') return;
    if (c != '\n') {
      if (length < LINE_MAX_) line[length++] = c;
      else over = true;
      return;
    }
    line[length] = 0;
    if (over || (length > 0 && !read(now, send))) bad++;
    length = 0;
    over = false;
  }

  void step(uint32_t now, const Inputs &in, Send send) {
    if (link == LIVE && now - heard > SILENCE_MS) {
      leave();
      link = LOST;
      lostAt = now;
    }
    if (link == LOST && now - lostAt > LOST_MS) link = IDLE;

    // the contacts, their bounces out
    uint16_t want = (uint16_t)((in.buttons & 3) | ((in.touch & 127) << 2));
    uint16_t pressed = 0;
    bool changed = false;
    for (int i = 0; i < CONTACTS; i++) {
      uint16_t bit = (uint16_t)(1 << i);
      if ((want & bit) == (held & bit) || now - settledAt[i] < SETTLE_MS) continue;
      held ^= bit;
      settledAt[i] = now;
      changed = true;
      if (held & bit) pressed |= bit;
    }
    if (in.left != left) {
      left = in.left;
      changed = true;
    }
    now_ = in;
    if (link == LIVE) {
      for (int i = 0; i < CONTACTS; i++)
        if ((pressed & (1 << i)) && now - ackAt[i] >= ACK_GAP_MS) ackAt[i] = now;
    } else {
      if (pressed & 1) hue = (uint8_t)((hue + 1) % HUES);
      if (pressed & 2) scene = (uint8_t)((scene + 1) % SCENES);
    }

    // the light followed slowly (a hand over the board is not the night)
    if (now - lightAt >= 50) {
      lightAt = now;
      int32_t d = (int32_t)in.light * 16 - light16;
      light16 += d / 16 + (d > 0 ? 1 : d < 0 ? -1 : 0);
    }

    if (!open) return;
    if (link == LIVE) {
      if (changed || now - sentAt >= BEAT_MS || (tilt && now - sentAt >= TILT_MS)) state(now, send);
    } else if (now - lastHello >= HELLO_MS) {
      lastHello = now;
      char b[64];
      snprintf(b, sizeof b, "H %d %s %s %s", PROTOCOL, NAME, VERSION, id);
      emit(b, send);
    }
  }

  /** What the eye should see, before the brightness: the game shows the same on its own board. */
  void look(uint32_t now, uint8_t out[LEDS * 3]) const {
    if (link == LIVE) {
      int32_t k = (int32_t)(now - frameAt < FADE_MS ? now - frameAt : FADE_MS);
      for (int i = 0; i < LEDS * 3; i++) out[i] = (uint8_t)(from[i] + (((int32_t)to[i] - from[i]) * k) / (int32_t)FADE_MS);
      for (int i = 0; i < CONTACTS; i++) {
        uint32_t dt = now - ackAt[i];
        if (dt >= ACK_MS) continue;
        int32_t w = (int32_t)(ACK_MS - dt);
        uint8_t *p = out + BESIDE[i] * 3;
        for (int c = 0; c < 3; c++) p[c] = (uint8_t)(p[c] + ((255 - (int32_t)p[c]) * w) / (int32_t)ACK_MS);
      }
      return;
    }
    if (link == LOST) {
      int32_t l = triangle(now - lostAt, 1000);
      for (int i = 0; i < LEDS; i++) put(out, i, 255, 120, 0, i % 5 == 2 ? l : l / 6);
      return;
    }
    const uint8_t *h = HUE[hue];
    if (scene == 0) {
      int32_t at = (int32_t)((now % 5000) / 5);
      for (int i = 0; i < LEDS; i++) {
        int32_t d = (at + i * 100) % 1000;
        put(out, i, h[0], h[1], h[2], d < 500 ? 18 + (237 * (500 - d)) / 500 : 18);
      }
    } else if (scene == 1) {
      int32_t l = 24 + (triangle(now, 6000) * 200) / 255;
      for (int i = 0; i < LEDS; i++) put(out, i, h[0], h[1], h[2], l);
    } else if (scene == 2) {
      bool flat = abs(now_.ax) < 4 && abs(now_.ay) < 4;
      for (int i = 0; i < LEDS; i++) {
        // (the bubble goes up: the high side lit)
        int32_t l = ((int32_t)LED_X[i] * now_.ax + (int32_t)LED_Y[i] * now_.ay) / 127;
        if (flat) put(out, i, 0, 220, 90, 160);
        else put(out, i, h[0], h[1], h[2], clamp(l * 12, 0, 255));
      }
    } else
      for (int i = 0; i < LEDS; i++) put(out, i, h[0], h[1], h[2], 230);
  }

  /** What the lights are given: the eye's curve, the brightness, the light of the room, the current's limit. */
  void pixels(uint32_t now, uint8_t out[LEDS * 3]) const {
    look(now, out);
    int32_t k = bright;
    if (autoLight) k = (k * (64 + ((light16 / 16) * 191) / 255)) / 255;
    if (k < 1 && bright > 0) k = 1;
    int32_t sum = 0;
    for (int i = 0; i < LEDS * 3; i++) {
      int32_t v = out[i];
      int32_t p = (((v * v) / 255) * k) / 255;
      if (p == 0 && v >= 24 && k > 0) p = 1;
      out[i] = (uint8_t)p;
      sum += p;
    }
    if (sum > LIGHT_CAP)
      for (int i = 0; i < LEDS * 3; i++) out[i] = (uint8_t)(((int32_t)out[i] * LIGHT_CAP) / sum);
  }

 private:
  char id[17] = "";
  bool open = false;
  char line[LINE_MAX_ + 1];
  int length = 0;
  bool over = false;
  uint32_t heard = 0, lostAt = 0, lastHello = 0, sentAt = 0, frameAt = 0, lightAt = 0;
  int32_t light16 = 128 * 16;
  uint8_t from[LEDS * 3] = {0}, to[LEDS * 3] = {0};
  uint16_t held = 0;
  uint8_t left = 0;
  Inputs now_ = {0, 0, 0, 0, 0, 0, 0};
  uint32_t settledAt[CONTACTS], ackAt[CONTACTS];

  static void put(uint8_t *out, int i, int32_t r, int32_t g, int32_t b, int32_t l) {
    out[i * 3] = (uint8_t)((r * l) / 255);
    out[i * 3 + 1] = (uint8_t)((g * l) / 255);
    out[i * 3 + 2] = (uint8_t)((b * l) / 255);
  }

  /** Nothing of the game's kept. */
  void leave() {
    link = IDLE;
    memset(from, 0, sizeof from);
    memset(to, 0, sizeof to);
    tilt = 0;
    toneHz = toneMs = 0;
    toneAsked = true;
  }

  void emit(const char *body, Send send) const {
    char b[LINE_MAX_ + 8];
    snprintf(b, sizeof b, ">%s*%02x", body, crc8(body, (int)strlen(body)));
    send(b);
  }

  void state(uint32_t now, Send send) {
    sentAt = now;
    char b[64];
    snprintf(b, sizeof b, "S %d %d %d %d %d %d %d %d", held & 3, held >> 2, left, now_.ax, now_.ay, now_.az, now_.light, bad);
    emit(b, send);
  }

  /** The numbers after the type: exactly n, each within its bounds. */
  static bool numbers(const char *s, int n, int32_t *v, int32_t max) {
    for (int i = 0; i < n; i++) {
      if (*s != ' ') return false;
      s++;
      int32_t x = 0, d = 0;
      while (*s >= '0' && *s <= '9') {
        x = x * 10 + (*s++ - '0');
        if (++d > 5) return false;
      }
      if (d == 0 || x > max) return false;
      v[i] = x;
    }
    return *s == 0;
  }

  bool read(uint32_t now, Send send) {
    if (line[0] != '>' || length < 5 || line[length - 3] != '*') return false;
    int hi = hexOf(line[length - 2]), lo = hexOf(line[length - 1]);
    if (hi < 0 || lo < 0 || crc8(line + 1, length - 4) != hi * 16 + lo) return false;
    line[length - 3] = 0;
    const char type = line[1];
    const char *rest = line + 2;
    int32_t v[3];
    if (type == 'G') {
      if (!numbers(rest, 1, v, 99) || v[0] != PROTOCOL) return false;
      heard = now;
      if (link != LIVE) {
        link = LIVE;
        memset(from, 0, sizeof from);
        memset(to, 0, sizeof to);
        frameAt = now;
      }
      if (open) state(now, send);
      return true;
    }
    if (type == 'Z') {
      if (*rest) return false;
      leave();
      lastHello = now;
      return true;
    }
    // (the rest is for a board greeted: what an older session left in the port is not obeyed)
    if (link != LIVE) return true;
    if (type == 'F') {
      if (rest[0] != ' ' || strlen(rest) != 61) return false;
      uint8_t next[LEDS * 3];
      for (int i = 0; i < LEDS * 3; i++) {
        int a = hexOf(rest[1 + i * 2]), b = hexOf(rest[2 + i * 2]);
        if (a < 0 || b < 0) return false;
        next[i] = (uint8_t)(a * 16 + b);
      }
      // (from what is seen now, the fingers' white left out)
      int32_t k = (int32_t)(now - frameAt < FADE_MS ? now - frameAt : FADE_MS);
      for (int i = 0; i < LEDS * 3; i++) from[i] = (uint8_t)(from[i] + (((int32_t)to[i] - from[i]) * k) / (int32_t)FADE_MS);
      memcpy(to, next, sizeof to);
      frameAt = now;
    } else if (type == 'C') {
      if (!numbers(rest, 3, v, 255) || v[1] > 1 || v[2] > 1) return false;
      bright = (uint8_t)v[0];
      autoLight = (uint8_t)v[1];
      tilt = (uint8_t)v[2];
    } else if (type == 'T') {
      if (!numbers(rest, 2, v, 5000) || v[0] < 100 || v[1] < 1 || v[1] > 1000) return false;
      toneHz = (uint16_t)v[0];
      toneMs = (uint16_t)v[1];
      toneAsked = true;
    } else if (type == 'D') {
      if (*rest) return false;
      char b[64];
      snprintf(b, sizeof b, "V %d %d %d %d %d %d %d", raw[0], raw[1], raw[2], raw[3], raw[4], raw[5], raw[6]);
      if (open) emit(b, send);
    } else
      return false;
    heard = now;
    return true;
  }
};

}  // namespace pupitre
