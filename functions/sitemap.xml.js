// Pages Function for /sitemap.xml — same as the mirror's (edge/sitemap.js).
import { sitemap } from '../edge/sitemap.js';

export const onRequestGet = () => sitemap();
