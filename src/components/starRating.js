/**
 * Renders read-only Material Symbols Rounded stars (supports 0.5 increments).
 */
export function renderStarsHtml(rating) {
  const num = Math.max(0, Math.min(5, Number(rating) || 0));
  let icons = '';
  for (let i = 1; i <= 5; i++) {
    if (num >= i) {
      icons += `<span class="material-symbols-rounded star-icon" aria-hidden="true">star</span>`;
    } else if (num >= i - 0.5) {
      icons += `<span class="material-symbols-rounded star-icon" aria-hidden="true">star_half</span>`;
    } else {
      icons += `<span class="material-symbols-rounded star-icon empty" aria-hidden="true">star</span>`;
    }
  }
  const label = num > 0 ? num.toFixed(num % 1 === 0 ? 1 : 1).replace('.', ',') : 'Sem nota';
  return `
    <span class="stars-display" aria-label="Nota ${label} de 5">
      ${icons}
      <span class="rating-number">${label}</span>
    </span>
  `;
}

/**
 * Interactive 5-star picker supporting clicking the same star again for half-star (.5).
 */
export function mountStarPicker(container, initialValue = 0, onChange = () => {}) {
  let currentValue = Math.max(0, Math.min(5, Number(initialValue) || 0));

  function render() {
    container.innerHTML = '';
    for (let i = 1; i <= 5; i++) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'star-pick-btn';
      btn.setAttribute('aria-label', `${i} estrela${i > 1 ? 's' : ''}`);

      let iconName = 'star';
      if (currentValue >= i) {
        btn.classList.add('filled');
      } else if (currentValue >= i - 0.5) {
        btn.classList.add('half');
        iconName = 'star_half';
      }

      btn.innerHTML = `<span class="material-symbols-rounded">${iconName}</span>`;
      btn.addEventListener('click', () => {
        if (currentValue === i) {
          currentValue = i - 0.5;
        } else if (currentValue === i - 0.5) {
          currentValue = i === 1 ? 0 : i;
        } else {
          currentValue = i;
        }
        render();
        onChange(currentValue);
      });
      container.appendChild(btn);
    }

    const valSpan = document.createElement('span');
    valSpan.className = 'star-picker-value';
    valSpan.textContent =
      currentValue > 0 ? `${String(currentValue).replace('.', ',')} / 5` : 'Toque para avaliar';
    container.appendChild(valSpan);
  }

  render();

  return {
    getValue: () => currentValue,
    setValue: (v) => {
      currentValue = Math.max(0, Math.min(5, Number(v) || 0));
      render();
    },
  };
}
