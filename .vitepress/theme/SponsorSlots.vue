<script setup lang="ts">
import { computed } from 'vue';
import SponsorBanner from './SponsorBanner.vue';
import {
  asideSponsors,
  showAsidePlaceholder,
  type SponsorItem,
} from './sponsors';

const props = withDefaults(defineProps<{
  sponsors?: SponsorItem[];
  includePlaceholder?: boolean;
  maxSlots?: number;
}>(), {
  sponsors: () => asideSponsors,
  includePlaceholder: showAsidePlaceholder,
  maxSlots: 3,
});

// Keep the sidebar useful for navigation: never render more than three slots.
const slots = computed<Array<SponsorItem | null>>(() => {
  const limit = Number.isFinite(props.maxSlots)
    ? Math.min(3, Math.max(1, Math.trunc(props.maxSlots)))
    : 3;
  const result: Array<SponsorItem | null> = props.sponsors.slice(0, limit);
  if (props.includePlaceholder && result.length < limit) {
    result.push(null);
  }
  return result;
});
</script>

<template>
  <div class="sponsor-slots">
    <SponsorBanner
      v-for="(item, index) in slots"
      :key="item ? item.id : `placeholder-${index}`"
      placement="aside"
      :sponsor="item"
    />
  </div>
</template>

<style scoped>
.sponsor-slots {
  display: grid;
  gap: 12px;
  width: 100%;
  max-width: 280px;
  margin-top: 20px;
}
</style>
