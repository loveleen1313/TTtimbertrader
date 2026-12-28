// A box that is not ticked is not sent by the browser. With 2 scaffoldings on one receipt the tick of the
// second one was then saved on the first. Here every scaffolding sends its own answer: the word, or empty.
document.addEventListener('formdata', function (e) {
  ['Labourup[]', 'Labourdown[]', 'Transportup[]', 'Transportdown[]'].forEach(function (name) {
    var boxes = Array.prototype.filter.call(e.target.elements, function (x) { return x.type === 'checkbox' && x.name === name; });
    if (!boxes.length) return;
    e.formData.delete(name);
    boxes.forEach(function (b) { e.formData.append(name, b.checked ? b.value : ''); });
  });
});
