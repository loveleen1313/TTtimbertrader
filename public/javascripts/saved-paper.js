// A saved GST bill on its own, as it is sent to the customer (/print/<id of the saved bill>, routes/savedBillRoutes.js).
// It keeps its own A4 print rules; this only tells bill-pdf.js how to make the picture of it.
(function () {
  const paper = document.querySelector('.receipt'); if (!paper) return;
  window.ttPaper = {
    fit() {},
    screen() {
      const last = paper.nextElementSibling, photo = !!paper.querySelector('img.bill');
      if (last && last.tagName === 'DIV') paper.append(last);   // "This is a computer-generated invoice." stands under the frame: only the paper itself comes into the picture
      return { css: '.receipt{width:820px!important;max-width:none!important;margin:0!important;' + (photo ? 'border:0!important;padding:0!important}.bill{width:100%!important;max-width:none!important;height:auto!important}' : '}') };
    }
  };
})();
