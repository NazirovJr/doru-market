// scripts/data/generate-jwt-keys.cjs — генерация RS256 ключей для JWT_PRIVATE_KEY/JWT_PUBLIC_KEY
// в формате .env (escape \n). Запуск: node scripts/data/generate-jwt-keys.cjs
// Как модуль (`require`) отдаёт generateJwtKeyPair() — им пользуется scripts/dev/setup.mjs.
const c = require('crypto')

const escapePem = (s) => s.replace(/\n/g, '\\n').replace(/"/g, '\\"')

/** Новая пара RS256 в виде готовых `.env`-значений (без обрамляющих кавычек, `\n` — литералами). */
function generateJwtKeyPair() {
  const { privateKey, publicKey } = c.generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  })
  return { privateKey: escapePem(privateKey), publicKey: escapePem(publicKey), kid: 'v1' }
}

module.exports = { generateJwtKeyPair }

if (require.main === module) {
  const pair = generateJwtKeyPair()
  console.log('JWT_PRIVATE_KEY="' + pair.privateKey + '"')
  console.log('JWT_PUBLIC_KEY="' + pair.publicKey + '"')
  console.log('JWT_KID=' + pair.kid)
}
