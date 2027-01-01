// Who makes RythMe, as shown under Settings > Tentang. What is empty is not shown.
export const REPO = 'https://github.com/juztmuzan/RythMe';
// Both lines stay English in every language: the maker's choice.
export const LINE = 'Don’t just listen. Live every word.';
export const MAKER = {
  name: 'Muzan',
  banner: ['/maker.webp', '/maker-front.webp'], // 1308 × 736 both: the whole picture, and what stands before the name
  words: 'Born ordinary. Built different.',
  links: [ // [icon, label, address]
    ['tiktok', 'TikTok', 'https://www.tiktok.com/@juzt.muzan'],
    ['instagram', 'Instagram', 'https://www.instagram.com/juzt.muzan'],
    ['github', 'GitHub', 'https://github.com/juztmuzan'],
  ],
  // The code is the maker's own, square for square; test/maker.test.mjs notices when the picture changes.
  qris: { code: '/qris.svg', name: 'muzan.tech, Konter', nmid: 'ID1026630699746' },
};
