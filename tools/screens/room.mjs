// Loaded into the API after tsx: room for more Games than one GM may run, because each state a screen is pictured in is a Game
// of its own. The object is the one the API's own import gets.
const { default: game } = await import(process.env.SCREENS_GAME_LIMITS)
game.limits.maxGamesPerGm = game.limits.maxGamesPerPlayer
