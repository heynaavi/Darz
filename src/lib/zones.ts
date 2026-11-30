import type { Zone } from './growth';

// The three zones of the paper growth chart she already uses. Colour in this app means only this.
export const ZONES: Record<Zone, {
  label: string; zoneName: string; headline: string; solid: string; deep: string; wash: string; tint: string;
  action: string; sub: string; say: (first: string) => string;
}> = {
  red: {
    label: 'गंभीर', zoneName: 'लाल ज़ोन', headline: 'गंभीर कुपोषण',
    solid: '#C0392B', deep: '#8E2419', wash: '#F9D9D2', tint: '#FBE6E1',
    action: 'आज ही NRC भेजिए',
    sub: 'NRC यानी पोषण पुनर्वास केंद्र, जहाँ बहुत दुबले बच्चों का इलाज होता है।',
    say: (n) => `${n} गंभीर कुपोषण में है। आज ही एन आर सी भेजिए।`,
  },
  yellow: {
    label: 'वज़न कम', zoneName: 'पीला ज़ोन', headline: 'वज़न कम है',
    solid: '#D99A00', deep: '#6B4A00', wash: '#FBEBB5', tint: '#FCF1CF',
    action: 'पोषण की सलाह दीजिए',
    sub: '15 दिन में दोबारा तौलिए।',
    say: (n) => `${n} का वज़न कम है। पोषण की सलाह दीजिए, और पंद्रह दिन में दोबारा तौलिए।`,
  },
  green: {
    label: 'ठीक', zoneName: 'हरा ज़ोन', headline: 'विकास ठीक है',
    solid: '#2E8B57', deep: '#1C5E3A', wash: '#CDEBD8', tint: '#E2F3E8',
    action: 'कुछ नहीं करना',
    sub: 'अगले महीने फिर तौलिए।',
    say: (n) => `${n} का विकास ठीक है।`,
  },
};
