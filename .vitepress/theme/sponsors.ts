export interface LocalizedText {
  zh: string;
  en: string;
}

export interface SponsorItem {
  id: string;
  name: string;
  url: string;
  displayUrl?: string;
  logo?: string;
  logoDark?: string;
  badge?: LocalizedText;
  description: LocalizedText;
  cta?: LocalizedText;
}

export const buzzaiSponsor: SponsorItem = {
  id: 'buzzai',
  name: 'BuzzAI',
  url: 'https://buzzai.cc/?utm_source=komari&utm_medium=sponsor&utm_campaign=komari_wiki',
  displayUrl: 'buzzai.cc',
  logo: '/assets/buzzai.png',
  logoDark: '/assets/buzzai-dark.png',
  badge: {
    zh: '赞助商',
    en: 'Sponsor',
  },
  description: {
    zh: '选什么模型，跑什么模型。 BuzzAI 全链路自建，只做纯净透传——不存对话记录，不经第三方倒手。把数据和选择权，原封不动留给你。',
    en: 'Run the exact model you choose. BuzzAI is built end-to-end in-house for pure pass-through—no conversation logs stored, no third-party middlemen. Your data and choices stay completely yours.',
  },
  cta: {
    zh: '立即体验',
    en: 'Visit',
  },
};

export const topSponsor: SponsorItem | null = buzzaiSponsor;

export const asideSponsors: SponsorItem[] = [buzzaiSponsor];

// Keep one "Advertise here" slot visible below active sponsors in the sidebar.
export const showAsidePlaceholder = true;
