import { LOCALES } from '../i18n';
/** getStaticPaths cho trang chỉ phụ thuộc ngôn ngữ. */
export const langPaths = () => LOCALES.map((lang) => ({ params: { lang } }));
