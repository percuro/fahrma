import { useI18n } from './context';

// Read once per connected app: these words come with their page, not with the app's start
const de = {
  title: 'Mit vorzimma verbinden',
  intro: (host: string) => `vorzimma (${host}) möchte in deinem Namen hier mitarbeiten. Wenn du zustimmst, darf es:`,
  may: {
    read: 'sehen, wer das Auto wann hat, ob eine Fahrt läuft und wo du beim Geld stehst',
    drive: 'Autos reservieren, Reservierungen ändern und absagen, Fahrten beginnen und beenden',
    invite: 'jemanden in diese Gruppe holen, den du in vorzimma einlädst',
  } as Record<string, string>,
  group: 'Gruppe',
  notMore: 'Mehr nicht: nichts an deinem Zugang, kein Tanken, keine Kosten, keine Einstellungen. Trennen kannst du die Verbindung jederzeit, in vorzimma oder hier im Profil unter „Schlüssel für andere Apps“.',
  confirm: 'Verbinden',
  startThere: 'Hier ist gerade nichts zu bestätigen. Beginne in vorzimma, im Profil unter „Verbunden mit“.',
  open: 'vorzimma öffnen',
  off: 'Diese Instanz ist nicht mit vorzimma eingerichtet (VORZIMMA_URL fehlt).',
  connecting: 'Wird verbunden …',
  joinIntro: (host: string) => `Du bekommst hier einen Zugang, kommst in die Gruppe und bist gleich mit vorzimma (${host}) verbunden. Dort geht dann in deinem Namen:`,
  joinAs: (name: string, username: string) => `Du heißt hier ${name} (@${username}).`,
  change: 'Ändern',
  joinSubmit: 'Beitreten und verbinden',
  joins: (group?: string | null) => `Du trittst damit auch der Gruppe ${group ? `„${group}“ ` : ''}bei, in die du eingeladen bist.`,
  withPassword: 'Lieber mit einem Passwort',
  withoutPassword: 'Lieber ohne Passwort',
  expired: 'Diese Einladung ist abgelaufen oder schon benutzt. Tippe in vorzimma noch einmal auf „Verbinden“, dann bekommst du eine neue.',
  expiredButHere: 'Diese Einladung ist abgelaufen oder schon benutzt. Du kannst aber eine Gruppe verbinden, in der du schon bist.',
  noGroup: 'Du bist hier noch in keiner Gruppe. Lege eine an oder lass dich einladen, dann geht es weiter.',
};

const en: typeof de = {
  title: 'Connect with vorzimma',
  intro: (host) => `vorzimma (${host}) would like to work here in your name. If you agree, it may:`,
  may: {
    read: 'see who has the car when, whether a trip is running and where you stand with the money',
    drive: 'reserve cars, change and cancel reservations, begin and finish trips',
    invite: 'let somebody into this group whom you invite in vorzimma',
  },
  group: 'Group',
  notMore: 'Nothing else: not your account, no fuel, no expenses, no settings. You can end the connection at any time, in vorzimma or here in the profile under “Keys for other apps”.',
  confirm: 'Connect',
  startThere: 'There is nothing to confirm here right now. Start in vorzimma, in the profile under “Connected with”.',
  open: 'Open vorzimma',
  off: 'This instance is not set up with vorzimma (VORZIMMA_URL is missing).',
  connecting: 'Connecting …',
  joinIntro: (host) => `You get an account here, join the group and are connected with vorzimma (${host}) right away. There it can then, in your name:`,
  joinAs: (name, username) => `You are called ${name} (@${username}) here.`,
  change: 'Change',
  joinSubmit: 'Join and connect',
  joins: (group) => (group ? `This also adds you to the group “${group}”, which you are invited to.` : 'This also adds you to the group you are invited to.'),
  withPassword: 'Use a password instead',
  withoutPassword: 'Do without a password',
  expired: 'This invitation has expired or was used already. Tap “Connect” in vorzimma once more to get a new one.',
  expiredButHere: 'This invitation has expired or was used already. You can still connect a group you are in.',
  noGroup: 'You are not in a group here yet. Create one or get invited, then go on.',
};

export const useConnectT = () => (useI18n().lang === 'de' ? de : en);
