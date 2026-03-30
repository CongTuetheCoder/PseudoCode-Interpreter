const codeArea = document.getElementById('code');
const lineNumbers = document.getElementById('line-numbers');

export const updateLineNumbers = () => {
    const lines = codeArea.value.split('\n').length;
    lineNumbers.innerHTML = Array.from({ length: lines }, (_, i) => i + 1).join('<br>');
};

codeArea.addEventListener('scroll', () => {
    lineNumbers.scrollTop = codeArea.scrollTop;
});

codeArea.addEventListener('input', updateLineNumbers);

updateLineNumbers();