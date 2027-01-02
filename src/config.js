// Ölçüler gerçek Jenga bloğuna göre: 1 birim = 10 cm.
// Blok: 7.5 cm × 2.5 cm × 1.5 cm (uzunluk × genişlik × yükseklik)
export const L = 0.75;
export const W = 0.25;
export const H = 0.15;
export const HALF = Object.freeze({ x: L / 2, y: H / 2, z: W / 2 });

export const LAYERS = 18;
export const BLOCKS = LAYERS * 3; // 54 blok

export const GRAVITY = -58; // 1 birim = 10 cm ölçeğinde gerçekçi his için hafif ayarlı
export const BLOCK_MASS = 0.25;

// Çekme: blok kendi uzun ekseninde kaydırılır. |s| >= PULL_CLEAR olunca blok kuleden ayrılmış sayılır.
export const PULL_CLEAR = 0.8;
export const PULL_MAX = 0.92;
export const PULL_LIFT = 0.012;
// Serbest çekiş: blok yarıdan fazla çıktıktan sonra (|s| >= PULL_AUTO_START) el eksenden yana
// doğru belirgin biçimde (ekranda PULL_AUTO_PERP piksel) kayarsa blok kalan yolu kendiliğinden
// tamamlar (PULL_AUTO_SPEED birim/sn) ve serbest taşımaya geçer; böylece çapraz/yana çekişler de
// blokla birlikte gelir. Tamamen düz eksen çekişi eskisi gibi PULL_CLEAR'a kadar elle sürer.
export const PULL_AUTO_START = 0.5;
export const PULL_AUTO_PERP = 44;
export const PULL_AUTO_SPEED = 3.2;

export const SNAP_TIME = 0.16; // üst kata oturma süresi (sn)
export const COLLAPSE_HOLD = 0.28; // çöküşün kalıcı olması için gereken süre

export const PLAYER_NAMES = ['Oyuncu 1', 'Oyuncu 2'];

export const STORAGE_KEYS = {
  sound: 'kule-ar-sound',
  player: 'kule-ar-player',
};
