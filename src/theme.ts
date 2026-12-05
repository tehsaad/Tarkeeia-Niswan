// "Mela": the orange, marigold yellow and cream of Pakistani truck art and
// festival bunting. Orange is for actions, yellow is for money, cream is the ground.
// Text pairs are checked for contrast: white on primary 4.6:1, ink on money 10.9:1.
export const colors = {
  bg: '#FFF3D6',        // cream ground
  card: '#FFFBF0',      // warm paper surface
  ink: '#2A1305',       // deep henna brown: text and dark surfaces
  muted: '#6B3A1E',
  soft: '#5A2E14',
  line: '#EBC48F',
  hair: '#F6DFB6',
  primary: '#CC4A00',   // vivid burnt orange
  primaryDark: '#9C3600',
  primaryInk: '#FFFFFF',
  bright: '#FF7A1A',    // festival orange, large shapes and dark text only
  tint: '#FFE0BF',
  money: '#FFC21A',     // marigold yellow: money only
  moneyTint: '#FFF0B3',
  moneyInk: '#7A4A06',
  danger: '#B42339',
  dangerTint: '#F9DCDC',
  dangerInk: '#8E1B2D',
  neutralTint: '#F6E6C8',
  onDark: '#F5C9A6',
};

export const fonts = {
  nastaliq: 'NotoNastaliqUrdu_700Bold',
  naskh: 'NotoNaskhArabic_400Regular',
  naskhBold: 'NotoNaskhArabic_700Bold',
  naskhSemi: 'NotoNaskhArabic_600SemiBold',
  latin: 'Figtree_400Regular',
  latinSemi: 'Figtree_600SemiBold',
  latinBold: 'Figtree_700Bold',
};

// Status pill colours: background, text.
export const statusTone: Record<string, [string, string]> = {
  open: [colors.neutralTint, colors.ink],
  assigned: [colors.moneyTint, colors.moneyInk],
  funded: [colors.tint, colors.primaryDark],
  completed: [colors.tint, colors.primaryDark],
  released: [colors.moneyTint, colors.moneyInk],
  disputed: [colors.dangerTint, colors.dangerInk],
  cancelled: [colors.neutralTint, colors.muted],
  ready: [colors.moneyTint, colors.moneyInk],
  collected: [colors.tint, colors.primaryDark],
  paid: [colors.tint, colors.primaryDark],
  pending: [colors.neutralTint, colors.ink],
  on_hold: [colors.dangerTint, colors.dangerInk],
  reported: [colors.moneyTint, colors.moneyInk],
  held: [colors.tint, colors.primaryDark],
  none: [colors.neutralTint, colors.ink],
};

export const rs = (n: number) => 'Rs ' + n.toLocaleString('en-US');
