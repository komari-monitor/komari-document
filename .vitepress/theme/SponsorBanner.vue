<script setup lang="ts">
import { computed } from 'vue';
import { useData } from 'vitepress';
import type { SponsorItem } from './sponsors';

const props = defineProps<{
  placement?: 'top' | 'aside';
  sponsor?: SponsorItem | null;
}>();

const { lang, frontmatter } = useData();
const isEn = computed(() => lang.value.startsWith('en'));

const placeholderCopy = computed(() => isEn.value ? {
  label: 'Advertisement',
  badge: 'AD',
  title: 'Advertise here',
  description: 'Support Komari. Reach developers.',
  email: 'Email',
} : {
  label: '广告',
  badge: 'AD',
  title: '广告位招租',
  description: '支持开源，让更多VPS玩家、开发者看见你的产品。',
  email: '邮件联系',
});

const sponsorCopy = computed(() => {
  const item = props.sponsor;
  if (!item) return null;
  const locale = isEn.value ? 'en' : 'zh';
  let displayUrl = item.displayUrl;
  if (!displayUrl) {
    try {
      displayUrl = new URL(item.url).hostname.replace(/^www\./, '');
    } catch {
      displayUrl = '';
    }
  }
  return {
    label: isEn.value ? `Sponsor: ${item.name}` : `赞助商：${item.name}`,
    badge: item.badge?.[locale] ?? (isEn.value ? 'Sponsor' : '赞助商'),
    description: item.description[locale],
    cta: item.cta?.[locale] ?? (isEn.value ? 'Visit' : '访问官网'),
    displayUrl,
  };
});

const logoVariants = computed(() => {
  const item = props.sponsor;
  if (!item?.logo) return [];
  if (!item.logoDark) return [{ src: item.logo, modeClass: '' }];
  return [
    { src: item.logo, modeClass: 'sponsor-banner__logo--light' },
    { src: item.logoDark, modeClass: 'sponsor-banner__logo--dark' },
  ];
});

// Sponsor contacts published in the Komari server README.
const email = 'mailto:komari@akz.moe';
const telegram = 'https://t.me/mamomoe';
</script>

<template>
  <aside
    v-if="!frontmatter.sponsorBannerHidden"
    class="sponsor-banner"
    :class="{
      'sponsor-banner--aside': placement === 'aside',
      'sponsor-banner--sponsor': Boolean(sponsor),
    }"
    :aria-label="sponsorCopy?.label ?? placeholderCopy.label"
  >
    <a
      v-if="sponsor && sponsorCopy"
      :href="sponsor.url"
      class="sponsor-banner__surface sponsor-banner__surface--link"
      target="_blank"
      rel="noopener noreferrer"
      :aria-label="sponsorCopy.label"
    >
      <div class="sponsor-banner__header">
        <span class="sponsor-banner__badge">{{ sponsorCopy.badge }}</span>
        <span v-if="!sponsor.logo || placement === 'aside'" class="sponsor-banner__title">{{ sponsor.name }}</span>
      </div>

      <img
        v-if="sponsor.cover && placement === 'aside'"
        :src="sponsor.cover"
        :alt="sponsor.name"
        class="sponsor-banner__cover"
        loading="lazy"
      />

      <span v-else-if="logoVariants.length" class="sponsor-banner__logo-wrap">
        <img
          v-for="variant in logoVariants"
          :key="variant.src"
          :src="variant.src"
          :alt="sponsor.name"
          class="sponsor-banner__logo"
          :class="variant.modeClass"
        />
      </span>

      <span class="sponsor-banner__description">{{ sponsorCopy.description }}</span>

      <div class="sponsor-banner__contacts">
        <span v-if="placement === 'aside' && sponsorCopy.displayUrl" class="sponsor-banner__domain">
          {{ sponsorCopy.displayUrl }}
        </span>
        <span class="sponsor-banner__button">
          {{ sponsorCopy.cta }}
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M7 17 17 7M7 7h10v10" />
          </svg>
        </span>
      </div>
    </a>

    <div v-else class="sponsor-banner__surface">
      <span class="sponsor-banner__badge">{{ placeholderCopy.badge }}</span>
      <span class="sponsor-banner__title">{{ placeholderCopy.title }}</span>
      <span class="sponsor-banner__description">{{ placeholderCopy.description }}</span>
      <div class="sponsor-banner__contacts">
        <a :href="email" class="sponsor-banner__email">{{ placeholderCopy.email }}</a>
        <a :href="telegram" class="sponsor-banner__button" target="_blank" rel="noopener noreferrer" aria-label="Telegram @mamomoe">
          Telegram
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M7 17 17 7M7 7h10v10" />
          </svg>
        </a>
      </div>
    </div>
  </aside>
</template>

<style scoped>
.sponsor-banner {
  --sponsor-bg: var(--vp-c-bg, #fff);
  --sponsor-fg: var(--vp-c-text-1, #18181b);
  --sponsor-muted: var(--vp-c-text-2, #71717a);
  --sponsor-border: var(--vp-c-border, #e4e4e7);
  --sponsor-hover: var(--vp-c-bg-soft, #f4f4f5);
  margin: 0 0 24px;
}
:global(html.dark .sponsor-banner) {
  --sponsor-bg: var(--vp-c-bg-soft, #152238);
  --sponsor-fg: var(--vp-c-text-1, #fafafa);
  --sponsor-muted: var(--vp-c-text-2, #a1a1aa);
  --sponsor-border: var(--vp-c-border, rgba(148, 163, 184, 0.22));
  --sponsor-hover: color-mix(in srgb, var(--vp-c-bg-soft, #152238) 70%, var(--vp-c-brand-soft, rgba(96, 165, 250, 0.18)));
}
.sponsor-banner__surface {
  display: flex;
  align-items: center;
  gap: 10px;
  min-width: 0;
  min-height: 48px;
  padding: 8px 12px;
  border: 1px solid var(--sponsor-border);
  border-radius: 6px;
  background: var(--sponsor-bg);
  color: var(--sponsor-fg);
  font-size: 12px;
  line-height: 20px;
}
.sponsor-banner__surface--link {
  text-decoration: none;
  transition: border-color .15s, background-color .15s;
}
.sponsor-banner__surface--link:hover {
  border-color: var(--vp-c-brand-2, var(--sponsor-muted));
  background: var(--sponsor-hover);
}
.sponsor-banner__surface--link:hover .sponsor-banner__button {
  background: var(--sponsor-bg);
}
.sponsor-banner__header {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 8px;
}
.sponsor-banner__badge {
  flex-shrink: 0;
  padding: 0 5px;
  border: 1px solid var(--sponsor-border);
  border-radius: 4px;
  color: var(--sponsor-muted);
  font-size: 10px;
  font-weight: 500;
  line-height: 18px;
}
.sponsor-banner__title {
  flex-shrink: 0;
  font-weight: 600;
}
.sponsor-banner__logo-wrap {
  display: inline-flex;
  flex-shrink: 0;
  align-items: center;
  justify-content: center;
}
.sponsor-banner__logo {
  display: block;
  width: auto;
  height: 26px;
  object-fit: contain;
}
.sponsor-banner .sponsor-banner__logo--dark {
  display: none;
}
:global(html.dark .sponsor-banner .sponsor-banner__logo--light) {
  display: none;
}
:global(html.dark .sponsor-banner .sponsor-banner__logo--dark) {
  display: block;
}
.sponsor-banner__description {
  min-width: 0;
  overflow: hidden;
  color: var(--sponsor-muted);
  text-overflow: ellipsis;
  white-space: nowrap;
}
.sponsor-banner--sponsor:not(.sponsor-banner--aside) .sponsor-banner__description {
  flex: 1 1 0;
  overflow: visible;
  text-overflow: clip;
  white-space: normal;
  line-height: 18px;
}
.sponsor-banner__contacts {
  display: flex;
  flex-shrink: 0;
  align-items: center;
  gap: 12px;
  margin-left: auto;
}
.sponsor-banner__email,
.sponsor-banner__domain {
  color: var(--sponsor-muted);
  text-decoration: none;
  text-underline-offset: 3px;
}
.sponsor-banner__email:hover {
  color: var(--sponsor-fg);
  text-decoration: underline;
}
.sponsor-banner__button {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 30px;
  padding: 0 9px;
  border: 1px solid var(--sponsor-border);
  border-radius: 4px;
  color: var(--sponsor-fg);
  font-weight: 500;
  text-decoration: none;
  transition: background-color .15s;
}
a.sponsor-banner__button:hover {
  background: var(--sponsor-hover);
}
.sponsor-banner a:focus-visible {
  outline: 2px solid var(--sponsor-muted);
  outline-offset: 3px;
}
:global(.VPHome .sponsor-banner) {
  max-width: 1280px;
  margin: 16px auto 0;
  padding: 0 24px;
}
@media (min-width: 640px) {
  :global(.VPHome .sponsor-banner) { padding: 0 48px; }
}
@media (min-width: 960px) {
  :global(.VPHome .sponsor-banner) { padding: 0 64px; }
}
@media (max-width: 767px) {
  .sponsor-banner:not(.sponsor-banner--sponsor) .sponsor-banner__description {
    display: none;
  }
  .sponsor-banner--sponsor:not(.sponsor-banner--aside) .sponsor-banner__surface {
    flex-wrap: wrap;
    gap: 8px 10px;
  }
  .sponsor-banner--sponsor:not(.sponsor-banner--aside) .sponsor-banner__description {
    flex: 1 0 100%;
    order: 3;
  }
}
@media (max-width: 359px) {
  .sponsor-banner__surface { flex-wrap: wrap; }
  .sponsor-banner__contacts { flex-wrap: wrap; }
}
@media (prefers-reduced-motion: reduce) {
  .sponsor-banner__surface--link,
  .sponsor-banner__button {
    transition: none;
  }
}

/* The aside uses the same understated visual language in a vertical layout. */
.sponsor-banner--aside {
  min-width: 0;
  margin: 0;
}
.sponsor-banner--aside .sponsor-banner__surface {
  box-sizing: border-box;
  display: grid;
  grid-template-columns: auto 1fr;
  align-content: space-between;
  height: 120px;
  min-height: 120px;
  max-height: 120px;
  gap: 6px 8px;
  padding: 12px;
}
.sponsor-banner--aside .sponsor-banner__title {
  font-size: 14px;
}
.sponsor-banner--aside .sponsor-banner__description {
  grid-column: 1 / -1;
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 2;
  overflow: hidden;
  white-space: normal;
  line-height: 18px;
}
.sponsor-banner--aside .sponsor-banner__contacts {
  grid-column: 1 / -1;
  width: 100%;
  margin: 0;
  justify-content: space-between;
  flex-wrap: wrap;
}

/* Active aside sponsors expand cleanly to fit logo and full copy without clipping. */
.sponsor-banner--aside.sponsor-banner--sponsor .sponsor-banner__surface {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  height: auto;
  min-height: 120px;
  max-height: none;
  gap: 8px;
}
.sponsor-banner--aside .sponsor-banner__logo-wrap {
  width: 100%;
  padding: 2px 0;
}
.sponsor-banner--aside .sponsor-banner__logo {
  max-width: 100%;
  height: 48px;
}
.sponsor-banner__cover {
  display: block;
  width: 100%;
  height: auto;
  aspect-ratio: 1200 / 628;
  object-fit: cover;
  border-radius: 8px;
}
.sponsor-banner--aside.sponsor-banner--sponsor .sponsor-banner__description {
  display: block;
  -webkit-line-clamp: unset;
  overflow: visible;
}
.sponsor-banner--aside.sponsor-banner--sponsor .sponsor-banner__button {
  height: 28px;
}
</style>
