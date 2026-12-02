function roundMoney(value) {
  return Math.round(Number(value) * 100) / 100;
}

module.exports = { roundMoney };
