// 景點實景照片：取自 Wikimedia Commons，皆為可再利用的創用 CC 授權，畫面上會標示作者與授權。
// 沒有照片的景點改用示意插圖。
export type Photo = { src: any; title: string; artist: string; license: string; page: string };
export const PHOTOS: Record<string, Photo> = {};
