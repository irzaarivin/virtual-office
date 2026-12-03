/** The security guard's brain: what he says (typewriter) and which pose he is in. Pure logic, no DOM. */
export const greeting = (hour) => (hour >= 4 && hour < 11 ? 'Selamat pagi' : hour >= 11 && hour < 15 ? 'Selamat siang' : hour >= 15 && hour < 18 ? 'Selamat sore' : 'Selamat malam');
export const mmss = (sec) => `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;

export const LINES = {
  welcome: (hour, name) => `${greeting(hour)}${name ? `. Selamat datang di ${name}` : ''}. Mohon tunjukkan ID dan kata sandi Anda.`,
  checking: 'Sebentar, saya periksa dulu…',
  granted: (user) => `Cocok. Silakan masuk, ${user}. Selamat bekerja!`,
  denied: 'Maaf, ID atau kata sandi tidak cocok. Coba periksa lagi.',
  retry: 'Silakan coba lagi.',
  locked: (sec) => `Terlalu banyak percobaan. Silakan tunggu ${mmss(sec)}.`,
  setup: 'Belum ada akun terdaftar. Minta administrator menjalankan “npm run user -- add <id>”.',
  offline: 'Maaf, gedung ini tampaknya tutup: server tidak menjawab. Coba sebentar lagi.',
  badKey: 'Maaf, kunci kantor ini tidak saya kenali. Periksa pengaturan kantornya.',
  origin: 'Maaf, gedung ini belum mengizinkan alamat aplikasi Anda masuk.',
};

/** modes: idle | checking | granted | denied | locked | setup */
export class Guard {
  mode = 'idle';
  since = 0;
  text = '';
  #full = '';
  #shown = 0;
  setMode(mode, t) { if (mode !== this.mode) { this.mode = mode; this.since = t; } }
  /** Start talking: the line is typed out character by character. */
  say(text) { this.#full = text; this.#shown = 0; this.text = ''; }
  /** Replace the line instantly (used for the lock-out countdown, which must not re-type every second). */
  set(text) { this.#full = text; this.#shown = text.length; this.text = text; }
  get line() { return this.#full; }
  update(dt) {
    if (this.#shown < this.#full.length) {
      this.#shown = Math.min(this.#full.length, this.#shown + dt * 48);
      this.text = this.#full.slice(0, Math.floor(this.#shown));
    }
  }
}
