// The board's own code (pupitre/panel.h) on the computer, driven by a script on its standard input: the tests compare it with its twin in
// the game (tests/pupitre-board.test.ts). One order a line:
//   o ms · c ms            the port opens, closes
//   i ms b t l ax ay az li the board's readings, one step
//   r ms text              a line received (its newline added)
//   p ms                   what is seen, then what the lights are given
#include "../pupitre/panel.h"

using namespace pupitre;

static void out(const char *line) { printf("< %s\n", line); }

int main() {
  static char buf[4096];
  Panel p;
  p.begin("0123456789abcdef", 0);
  while (fgets(buf, sizeof buf, stdin)) {
    unsigned ms = 0;
    int used = 0;
    if (sscanf(buf + 1, " %u%n", &ms, &used) != 1) continue;
    const char *rest = buf + 1 + used;
    if (buf[0] == 'o' || buf[0] == 'c') p.port(buf[0] == 'o', ms);
    else if (buf[0] == 'i') {
      int v[7];
      if (sscanf(rest, "%d %d %d %d %d %d %d", v, v + 1, v + 2, v + 3, v + 4, v + 5, v + 6) != 7) return 1;
      Inputs in = {(uint8_t)v[0], (uint8_t)v[1], (uint8_t)v[2], (int16_t)v[3], (int16_t)v[4], (int16_t)v[5], (uint8_t)v[6]};
      p.step(ms, in, out);
      if (p.toneAsked) {
        printf("tone %d %d\n", p.toneHz, p.toneMs);
        p.toneAsked = false;
      }
    } else if (buf[0] == 'r')
      for (const char *c = rest + 1; *c; c++) p.receive(*c, ms, out);
    else if (buf[0] == 'p') {
      uint8_t a[LEDS * 3];
      p.look(ms, a);
      printf("%d ", p.link);
      for (int i = 0; i < LEDS * 3; i++) printf("%02x", a[i]);
      p.pixels(ms, a);
      printf(" ");
      for (int i = 0; i < LEDS * 3; i++) printf("%02x", a[i]);
      printf(" %d\n", p.bad);
    }
  }
  return 0;
}
