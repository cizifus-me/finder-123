document.addEventListener('DOMContentLoaded', async () => {
  await window.i18nReady;

  const priceOptions = document.querySelectorAll('.price-option');
  const donateBtn = document.querySelector('.donate-btn');
  let selectedAmount = 3000;

  if (priceOptions && donateBtn) {
    priceOptions.forEach((option) => {
      option.addEventListener('click', () => {
        document.querySelector('.price-option.selected')?.classList.remove('selected');
        option.classList.add('selected');
        selectedAmount = parseInt(option.textContent.replace(',', '').replace('원', ''));
      });
    });

    donateBtn.addEventListener('click', (e) => {
      e.preventDefault();
      window.open(`http://www.trendfactory.kr/v5/123finder/coffee?tip=${selectedAmount}`, '_blank');
    });
  }
});
