// Stands in for api/src/auth.ts in the screen check only (see steady.mjs). Never part of the API.
export function cognitoVerifier() {
  return async token => {
    try {
      return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()).sub ?? null
    } catch {
      return null
    }
  }
}
