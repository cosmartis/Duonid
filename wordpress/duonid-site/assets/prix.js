/* Choix manuel du pays pour les prix. Aucune redirection selon l'adresse IP. */
document.querySelectorAll('.duonid-prix').forEach(function (bloc) {
	var select = bloc.querySelector('.duonid-prix__pays select');
	if (!select) return;
	var data = JSON.parse(bloc.getAttribute('data-prix') || '{}');
	select.addEventListener('change', function () {
		var v = data[select.value];
		if (!v) return;
		bloc.querySelectorAll('[data-v]').forEach(function (el) { el.textContent = v[el.getAttribute('data-v')]; });
		bloc.querySelector('.duonid-prix__calcul').hidden = !v.economie;
	});
});
