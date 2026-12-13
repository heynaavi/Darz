import type { Zone } from './growth';

// The three zones of the paper growth chart she already uses. Colour in this app means only this.
export const ZONES: Record<Zone, {
  label: string; zoneName: string; headline: string; solid: string; deep: string; wash: string; tint: string;
  action: string; sub: string; say: (first: string) => string;
}> = {
  red: {
    label: 'गंभीर', zoneName: 'लाल ज़ोन', headline: 'गंभीर कुपोषण',
    solid: '#C63E2C', deep: '#8A2416', wash: '#F6D3CC', tint: '#FBE3DE',
    action: 'आज ही NRC भेजिए',
    sub: 'NRC यानी पोषण पुनर्वास केंद्र, जहाँ बहुत दुबले बच्चों का इलाज होता है।',
    say: (n) => `${n} गंभीर कुपोषण में है। आज ही एन आर सी भेजिए।`,
  },
  yellow: {
    label: 'वज़न कम', zoneName: 'पीला ज़ोन', headline: 'वज़न कम है',
    solid: '#C4860A', deep: '#7A5200', wash: '#F6E2AE', tint: '#FBEFD0',
    action: 'पोषण की सलाह दीजिए',
    sub: '15 दिन में दोबारा तौलिए।',
    say: (n) => `${n} का वज़न कम है। पोषण की सलाह दीजिए, और पंद्रह दिन में दोबारा तौलिए।`,
  },
  green: {
    label: 'ठीक', zoneName: 'हरा ज़ोन', headline: 'विकास ठीक है',
    solid: '#1E8A5A', deep: '#125C3B', wash: '#CBE8D6', tint: '#E2F3E9',
    action: 'कुछ नहीं करना',
    sub: 'अगले महीने फिर तौलिए।',
    say: (n) => `${n} का विकास ठीक है।`,
  },
};
