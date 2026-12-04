// "Peacock and marigold": see the design canvas's Design system board.
export const colors = {
  bg: '#F4F7F6',        // ground
  card: '#FFFFFF',      // surface
  ink: '#13232B',
  muted: '#4A5D63',
  soft: '#2F4A4F',
  line: '#C9D6D3',
  hair: '#E3EAE8',
  primary: '#0B6E69',   // peacock
  primaryDark: '#08504C',
  primaryInk: '#FFFFFF',
  tint: '#DCEEEA',
  money: '#E9A23B',     // marigold: money only
  moneyTint: '#FBEBD0',
  moneyInk: '#7A4A06',
  danger: '#B42339',
  dangerTint: '#F7DDE1',
  dangerInk: '#8E1B2D',
  neutralTint: '#E6ECEB',
  onDark: '#BFD0CD',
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
};

export const rs = (n: number) => 'Rs ' + n.toLocaleString('en-US');
