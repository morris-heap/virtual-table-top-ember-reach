/** Where a portrait is (VTTER-224): a signed link, the image itself (a `data:` address), or a file that ships with the app, named from the app's own address. */
export const portraitSrc = (url: string) => (/^(https?|data):/.test(url) ? url : import.meta.env.BASE_URL + url)
