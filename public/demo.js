const button = document.querySelector('#increment');
const output = document.querySelector('#total');
let count = 0;

button.disabled = false;
button.addEventListener('click', () => {
  count += 1;
  output.value = count.toLocaleString();
});
