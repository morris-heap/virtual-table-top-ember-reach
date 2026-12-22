/** Where a portrait is (VTTER-224): a signed link, or a file that ships with the app, named from the app's own address. */
export const portraitSrc = (url: string) => (/^https?:/.test(url) ? url : import.meta.env.BASE_URL + url)
