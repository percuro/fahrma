import { useI18n } from './context';

// Read once per connected app: these words come with their page, not with the app's start
const de = {
  title: 'Mit vorzimma verbinden',
  intro: (host: string) => `vorzimma (${host}) möchte in deinem Namen hier mitarbeiten. Wenn du zustimmst, darf es:`,
  may: {
    read: 'sehen, wer das Auto wann hat, ob eine Fahrt läuft und wo du beim Geld stehst',
    drive: 'Autos reservieren, Reservierungen ändern und absagen, Fahrten beginnen und beenden',
  } as Record<string, string>,
  group: 'Gruppe',
  notMore: 'Mehr nicht: kein Zugang zu deinem Konto, kein Tanken, keine Kosten, keine Einstellungen. Trennen kannst du die Verbindung jederzeit, in vorzimma oder hier im Profil unter „Schlüssel für andere Apps“.',
  confirm: 'Verbinden',
  startThere: 'Hier ist gerade nichts zu bestätigen. Beginne in vorzimma, im Profil unter „Verbunden mit“.',
  open: 'vorzimma öffnen',
  off: 'Diese Instanz ist nicht mit vorzimma eingerichtet (VORZIMMA_URL fehlt).',
  noGroup: 'Du bist hier noch in keiner Gruppe. Lege eine an oder lass dich einladen, dann geht es weiter.',
};

const en: typeof de = {
  title: 'Connect with vorzimma',
  intro: (host) => `vorzimma (${host}) would like to work here in your name. If you agree, it may:`,
  may: {
    read: 'see who has the car when, whether a trip is running and where you stand with the money',
    drive: 'reserve cars, change and cancel reservations, begin and finish trips',
  },
  group: 'Group',
  notMore: 'Nothing else: not your account, no fuel, no expenses, no settings. You can end the connection at any time, in vorzimma or here in the profile under “Keys for other apps”.',
  confirm: 'Connect',
  startThere: 'There is nothing to confirm here right now. Start in vorzimma, in the profile under “Connected with”.',
  open: 'Open vorzimma',
  off: 'This instance is not set up with vorzimma (VORZIMMA_URL is missing).',
  noGroup: 'You are not in a group here yet. Create one or get invited, then go on.',
};

export const useConnectT = () => (useI18n().lang === 'de' ? de : en);
