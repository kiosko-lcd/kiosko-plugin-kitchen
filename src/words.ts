/** What the kitchen writes, in its five languages. */
import type { Localized, PluralForms } from '@kiosko/sdk';
import type { Activity } from './brigade.ts';

const L = (en: string, es: string, de: string, hant: string, hans: string): Localized => ({ en, es, de, 'zh-Hant': hant, 'zh-Hans': hans });

/** What each activity says under a cook's project (the `state` labels, the simple view, the card). */
export const ACTIVITY: Record<Activity, Localized> = {
  cook: L('Cooking', 'Cocinando', 'Kocht', '烹調中', '烹调中'),
  think: L('Thinking', 'Pensando', 'Überlegt', '思考中', '思考中'),
  pass: L('Service!', '¡Servicio!', 'Service!', '出餐！', '出餐！'),
  question: L('Question!', '¡Pregunta!', 'Frage!', '有問題！', '有问题！'),
  plated: L('Plated', 'Emplatado', 'Angerichtet', '已擺盤', '已摆盘'),
  fresh: L('Just in', 'Recién llegado', 'Gerade da', '剛上工', '刚上工'),
  smoke: L('API error', 'Error de API', 'API-Fehler', 'API 錯誤', 'API 错误'),
  rest: L('On a break', 'En el descanso', 'In der Pause', '休息中', '休息中'),
};

export const WORDS = {
  you: L('Chef', 'Chef', 'Chef', '主廚', '主厨'),
  onCall: L('on the phone', 'al teléfono', 'am Telefon', '講電話中', '打电话中'),
  more: L('+{n}', '+{n}', '+{n}', '+{n}', '+{n}'),
  oido: L('Heard!', '¡Oído!', 'Gehört!', '收到！', '收到！'),
  bravo: L('Bravo!', '¡Bravo!', 'Bravo!', '好棒！', '好棒！'),
  marching: L('Order up: {p}!', '¡Marchando {p}!', '{p} kommt!', '{p} 上菜！', '{p} 上菜！'),
  rush: L('Rush hour!', '¡Hora punta!', 'Stoßzeit!', '尖峰時段！', '高峰时段！'),
  nothing: L('Nothing at the pass', 'Nada en el pase', 'Nichts am Pass', '出餐口沒有單', '出餐口没有单'),
  emptyKitchen: L('The kitchen is quiet', 'La cocina está tranquila', 'Die Küche ist ruhig', '廚房很安靜', '厨房很安静'),
  waited: L('waiting {t}', 'esperando {t}', 'wartet seit {t}', '已等 {t}', '已等 {t}'),
  summary: L('Today’s service', 'El servicio de hoy', 'Der heutige Service', '今天的營業', '今天的营业'),
  youWaited: L('They waited for you {t} in all', 'Te esperaron {t} en total', 'Sie haben insgesamt {t} auf dich gewartet', '總共等了你 {t}', '总共等了你 {t}'),
  nobodyWaited: L('Nobody had to wait for you', 'Nadie tuvo que esperarte', 'Niemand musste auf dich warten', '沒有人需要等你', '没有人需要等你'),
};

export const MEAL = {
  breakfast: L('Breakfast', 'Desayunos', 'Frühstück', '早餐', '早餐'),
  lunch: L('Lunch service', 'Servicio de comidas', 'Mittagsservice', '午餐時段', '午餐时段'),
  afternoon: L('Between services', 'Entre servicios', 'Zwischen den Services', '午後空檔', '午后空档'),
  dinner: L('Dinner service', 'Servicio de cenas', 'Abendservice', '晚餐時段', '晚餐时段'),
  closed: L('Closed', 'Cerrado', 'Geschlossen', '打烊', '打烊'),
};

export const MORE_WAITING: Record<string, PluralForms> = {
  en: { one: 'and {n} more', other: 'and {n} more' },
  es: { one: 'y {n} más', other: 'y {n} más' },
  de: { one: 'und {n} weitere', other: 'und {n} weitere' },
  'zh-Hant': { other: '還有 {n} 張' },
  'zh-Hans': { other: '还有 {n} 张' },
};

export const COOKING: Record<string, PluralForms> = {
  en: { one: '{n} cooking', other: '{n} cooking' },
  es: { one: '{n} cocinando', other: '{n} cocinando' },
  de: { one: '{n} kocht', other: '{n} kochen' },
  'zh-Hant': { other: '{n} 人烹調中' },
  'zh-Hans': { other: '{n} 人烹调中' },
};

export const PLATED: Record<string, PluralForms> = {
  en: { one: '{n} plated', other: '{n} plated' },
  es: { one: '{n} emplatado', other: '{n} emplatados' },
  de: { one: '{n} angerichtet', other: '{n} angerichtet' },
  'zh-Hant': { other: '{n} 道已擺盤' },
  'zh-Hans': { other: '{n} 道已摆盘' },
};

export const DISHES_OUT: Record<string, PluralForms> = {
  en: { one: '{n} dish out', other: '{n} dishes out' },
  es: { one: '{n} plato servido', other: '{n} platos servidos' },
  de: { one: '{n} Gericht serviert', other: '{n} Gerichte serviert' },
  'zh-Hant': { other: '已出 {n} 道菜' },
  'zh-Hans': { other: '已出 {n} 道菜' },
};

export const WITH_PR: Record<string, PluralForms> = {
  en: { one: '{n} to the dining room (pull request)', other: '{n} to the dining room (pull requests)' },
  es: { one: '{n} al comedor (pull request)', other: '{n} al comedor (pull requests)' },
  de: { one: '{n} in den Speisesaal (Pull-Request)', other: '{n} in den Speisesaal (Pull-Requests)' },
  'zh-Hant': { other: '{n} 道送進餐廳（拉取請求）' },
  'zh-Hans': { other: '{n} 道送进餐厅（拉取请求）' },
};
