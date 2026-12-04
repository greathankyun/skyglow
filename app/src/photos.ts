// 景點實景照片（Wikimedia Commons，依授權標示作者與授權）。沒有照片的景點會改用示意插圖。
export type Photo = { src: any; title: string; artist: string; license: string; page: string };

export const PHOTOS: Record<string, Photo> = {
  beimen: {
    src: require('../assets/photos/beimen.jpg'),
    title: 'The Jingzaijiao Tile-paved Salt Fields 2',
    artist: 'WEI, WAN-CHEN（魏琬臻）',
    license: 'CC BY-SA 4.0',
    page: 'https://commons.wikimedia.org/wiki/File:The_Jingzaijiao_Tile-paved_Salt_Fields_(_WEI,_WAN-CHEN_)_2.jpg',
  },
  sizihwan: {
    src: require('../assets/photos/sizihwan.jpg'),
    title: 'Sizihwan sunset 3',
    artist: 'Pilzland',
    license: 'CC BY-SA 3.0',
    page: 'https://commons.wikimedia.org/wiki/File:Sizihwan_sunset_3.JPG',
  },
  tamsui: {
    src: require('../assets/photos/tamsui.jpg'),
    title: "Tamsui Fisherman's Wharf 2012",
    artist: 'MiNe',
    license: 'CC BY 2.0',
    page: 'https://commons.wikimedia.org/wiki/File:Tamsui_Fisherman%27s_Wharf_2012.jpg',
  },
};
