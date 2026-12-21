const jwt = require('jsonwebtoken');

/**
 * Metadata del SSO solo si el token tiene firma válida; si no, {}.
 * Las rutas toman de aquí datos sensibles (p. ej. cotizacionID), así que nunca
 * deben salir de un token decodificado sin verificar.
 * @param {string} token
 * @param {string} secret
 * @returns {object}
 */
function signedMetadata(token, secret) {
  if (!token || !secret) return {};
  try {
    const payload = jwt.verify(token, secret, { ignoreExpiration: true });
    return payload && payload.metadata && typeof payload.metadata === 'object' ? payload.metadata : {};
  } catch {
    return {};
  }
}

module.exports = { signedMetadata };
