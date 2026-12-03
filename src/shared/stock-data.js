'use strict';

function validStock(stock) {
  const validNumber = value => Number.isSafeInteger(value) && value >= 0;
  return Array.isArray(stock?.products) && stock.products.every(product =>
      validNumber(product?.id) && product.id > 0 && typeof product.name === 'string' &&
      typeof product.sku === 'string' && typeof product.category === 'string' &&
      Number.isFinite(product.price) && product.price >= 0 && validNumber(product.stock) &&
      validNumber(product.minimum ?? 5) && typeof (product.active ?? true) === 'boolean') &&
      new Set(stock.products.map(product => product.id)).size === stock.products.length &&
      Array.isArray(stock.movements) && stock.movements.every(movement =>
        validNumber(movement?.id) && typeof movement.product === 'string' &&
        ['entrada', 'saida', 'ajuste'].includes(movement.type) && Number.isSafeInteger(movement.quantity) &&
        typeof (movement.note ?? '') === 'string' && typeof (movement.responsible ?? '') === 'string' &&
        typeof movement.date === 'string' && Number.isFinite(Date.parse(movement.date))) &&
      new Set(stock.movements.map(movement => movement.id)).size === stock.movements.length &&
      (stock.inventories === undefined || (Array.isArray(stock.inventories) &&
        stock.inventories.every(entry => entry && typeof entry.product === 'string' &&
          typeof entry.reason === 'string' && typeof entry.responsible === 'string' &&
          typeof entry.date === 'string' && Number.isFinite(Date.parse(entry.date)) &&
          validNumber(entry.previous) && validNumber(entry.counted))));
}

if (typeof module !== 'undefined' && module.exports) module.exports = {validStock};
