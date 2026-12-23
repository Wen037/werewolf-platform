import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Lang } from '../shared/boards.ts';
import type { ErrorCode } from '../shared/protocol.ts';

const zh = {
  brand: '坡の狼人杀',
  switchTo: 'EN',
  switchLabel: 'Switch to English',
  slogan: '天黑，请闭眼。',
  intro: '人坐在一起玩，法官交给网页。房主也能下场当玩家。',
  create: '创建房间，请法官',
  already: '朋友已经开好房',
  code: '房间号',
  codeHint: '4 位数字',
  password: '密码',
  passwordHint: '3 位数字',
  name: '你的名字',
  nameHint: '最多 10 个字',
  join: '加入房间',
  openScreen: '桌上有平板或电脑？开大屏',
  backTo: (code: string) => `回到房间 ${code}`,
  back: '返回',
  leave: '离开',
  setup: '今晚玩哪副板子？',
  open: '开房',
  players: (n: number) => `${n} 人`,
  camps: (w: number, g: number, v: number) => `${w} 狼 ${g} 神 ${v} 民`,
  room: '房间',
  invite: '让朋友进来',
  inviteSub: '输入房间号和密码，或者扫码。你也选一个座位。',
  findSeat: '找到你的座位',
  findSeatSub: '点和真实座位一样的号。',
  seated: '已就座',
  missing: (seats: number[]) => (seats.length > 3 ? `还差 ${seats.length} 人` : `还差 ${seats.join('、')} 号`),
  full: '人齐了',
  emptySeat: '空位',
  you: '你',
  offline: '离线',
  seatLabel: (n: number, who: string) => `${n} 号，${who}`,
  stand: '站起来',
  qr: '二维码',
  qrAlt: '加入房间的二维码',
  close: '关闭',
  changeBoard: '换板子',
  closeRoom: '解散房间',
  closeRoomAsk: '解散后，所有人都会离开这个房间。',
  clearSeatAsk: (n: number, who: string) => `让 ${n} 号 ${who} 离开座位？`,
  confirm: '确定',
  cancel: '取消',
  waitHost: '等房主开始',
  startSoon: '发身份还在做',
  waitSeats: '等大家坐好',
  screenHelp: '把这台设备放桌子中间。朋友用手机扫码，按真实座位点自己的号。',
  screenPublic: '这块屏幕只显示公开信息。',
  connecting: '正在连接…',
  reconnecting: '网断了，正在重连…',
  closed: '这个房间已经关闭',
  home: '回主页',
  notFound: '找不到这个页面',
  offlineError: '连不上，请检查网络后再试。',
  errors: {
    badRequest: '这个操作不行，请再试一次。',
    badName: '名字要 1 到 10 个字。',
    noRoom: '没有这个房间，请核对房间号。',
    wrongPassword: '密码不对。',
    tooManyTries: '密码错太多次了，请等一分钟再试。',
    roomFull: '这个房间进不去了，人数已满。',
    seatTaken: '这个座位刚被别人坐了。',
    notHost: '只有房主可以这样做。',
    signedOut: '你已经离开这个房间，请重新加入。',
    noFreeRoom: '现在开不了房，请过一会儿再试。',
  } satisfies Record<ErrorCode, string>,
};

const en: typeof zh = {
  brand: 'Werewolf SG',
  switchTo: '中文',
  switchLabel: '切换到中文',
  slogan: 'Night falls. Close your eyes.',
  intro: 'Play around a real table and let the web page be the judge. The host can play too.',
  create: 'Create a room',
  already: 'Friends already have a room',
  code: 'Room',
  codeHint: '4 digits',
  password: 'Password',
  passwordHint: '3 digits',
  name: 'Your name',
  nameHint: 'Up to 10 characters',
  join: 'Join the room',
  openScreen: 'Tablet or laptop on the table? Open the big screen',
  backTo: (code) => `Back to room ${code}`,
  back: 'Back',
  leave: 'Leave',
  setup: 'Which role set tonight?',
  open: 'Open the room',
  players: (n) => `${n} players`,
  camps: (w, g, v) => `${w} wolves, ${g} specials, ${v} villagers`,
  room: 'Room',
  invite: 'Let your friends in',
  inviteSub: 'They enter the room number and password, or scan the code. Pick your own seat too.',
  findSeat: 'Find your seat',
  findSeatSub: 'Tap the number of your real seat.',
  seated: 'Seated',
  missing: (seats) => (seats.length > 3 ? `${seats.length} seats open` : `Waiting for ${seats.join(', ')}`),
  full: 'Everyone is here',
  emptySeat: 'Open',
  you: 'You',
  offline: 'Offline',
  seatLabel: (n, who) => `Seat ${n}, ${who}`,
  stand: 'Stand up',
  qr: 'QR code',
  qrAlt: 'QR code to join the room',
  close: 'Close',
  changeBoard: 'Change role set',
  closeRoom: 'Close the room',
  closeRoomAsk: 'Everyone will leave this room.',
  clearSeatAsk: (n, who) => `Move ${who} out of seat ${n}?`,
  confirm: 'Confirm',
  cancel: 'Cancel',
  waitHost: 'Waiting for the host',
  startSoon: 'Dealing roles is coming soon',
  waitSeats: 'Waiting for everyone to sit',
  screenHelp: 'Put this device mid-table. Friends scan with their phones and tap their real seat.',
  screenPublic: 'This screen shows public information only.',
  connecting: 'Connecting…',
  reconnecting: 'Connection lost. Reconnecting…',
  closed: 'This room is closed',
  home: 'Home',
  notFound: 'Page not found',
  offlineError: 'Could not connect. Check your network and try again.',
  errors: {
    badRequest: 'That did not work. Please try again.',
    badName: 'Names need 1 to 10 characters.',
    noRoom: 'No such room. Check the number.',
    wrongPassword: 'Wrong password.',
    tooManyTries: 'Too many wrong passwords. Wait a minute and try again.',
    roomFull: 'This room is full.',
    seatTaken: 'Someone just took that seat.',
    notHost: 'Only the host can do that.',
    signedOut: 'You have left this room. Please join again.',
    noFreeRoom: 'No room is available right now. Try again soon.',
  },
};

const texts = { zh, en };
const KEY = 'lang';

const LangContext = createContext<{ lang: Lang; t: typeof zh; toggle: () => void } | null>(null);

function firstLang(): Lang {
  const saved = localStorage.getItem(KEY);
  if (saved === 'zh' || saved === 'en') return saved;
  return navigator.language.startsWith('zh') ? 'zh' : 'en';
}

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState(firstLang);
  const t = texts[lang];

  useEffect(() => {
    document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en';
    document.title = t.brand;
  }, [lang, t]);

  const toggle = () => {
    const next = lang === 'zh' ? 'en' : 'zh';
    localStorage.setItem(KEY, next);
    setLang(next);
  };
  return <LangContext value={{ lang, t, toggle }}>{children}</LangContext>;
}

export function useLang() {
  const value = useContext(LangContext);
  if (!value) throw new Error('useLang needs LangProvider');
  return value;
}
