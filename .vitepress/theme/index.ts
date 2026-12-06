import { h } from "vue";
import DefaultTheme from "vitepress/theme";
import SponsorBanner from "./SponsorBanner.vue";
import SponsorSlots from "./SponsorSlots.vue";
import { topSponsor } from "./sponsors";
import "./custom.css";

export default {
  extends: DefaultTheme,
  Layout: () => h(DefaultTheme.Layout, null, {
    "home-hero-before": () => h(SponsorBanner, { sponsor: topSponsor }),
    "doc-before": () => h(SponsorBanner, { sponsor: topSponsor }),
    "aside-outline-after": () => h(SponsorSlots),
  }),
};
