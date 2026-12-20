/* Démonstration du lien : un appui sur un bouton, comme dans l'application. */
document.querySelectorAll('.duonid-demo--lien').forEach(function (d) {
	var q = d.querySelector('[data-etape=question]');
	var r = d.querySelector('[data-etape=reponse]');
	d.addEventListener('click', function (e) {
		var b = e.target.closest('[data-reponse]');
		if (!b) return;
		var v = b.getAttribute('data-reponse');
		if (v === 'rejouer') {
			r.hidden = true; q.hidden = false;
			q.querySelector('button').focus();
			return;
		}
		r.querySelector('[data-texte-oui]').hidden = v !== 'oui';
		r.querySelector('[data-texte-non]').hidden = v !== 'non';
		q.hidden = true; r.hidden = false;
		r.querySelector('button').focus();
	});
});
