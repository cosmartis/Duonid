/* Liste d'attente : les boutons « Essayer » et « Se connecter » ouvrent le formulaire sur le site. */
(function () {
	'use strict';
	var d = document.getElementById('duonid-attente');
	if (!d || typeof d.showModal !== 'function') return; // Sans <dialog>, le lien mène à la page Contact.
	var f = d.querySelector('form');

	function voir(sel, oui) { d.querySelectorAll(sel).forEach(function (e) { e.hidden = !oui; }); }

	function ouvrir(origine) {
		var c = origine === 'connexion';
		f.origine.value = origine;
		voir('[data-titre-essai],[data-texte-essai]', !c);
		voir('[data-titre-connexion],[data-texte-connexion]', c);
		d.setAttribute('aria-labelledby', c ? 'duonid-attente-titre-c' : 'duonid-attente-titre');
		voir('.duonid-attente__champ', true);
		voir('.duonid-attente__ok,.duonid-attente__erreur', false);
		d.showModal();
		f.email.focus();
	}

	document.addEventListener('click', function (e) {
		var a = e.target.closest('a[data-duonid-attente]');
		if (!a) return;
		e.preventDefault();
		ouvrir(a.getAttribute('data-duonid-attente'));
	});

	d.addEventListener('click', function (e) {
		if (e.target === d || e.target.closest('[data-fermer]')) d.close();
	});

	f.addEventListener('submit', function (e) {
		e.preventDefault();
		var b = f.querySelector('[type=submit]');
		b.disabled = true;
		voir('.duonid-attente__erreur', false);
		fetch(f.getAttribute('action'), { method: 'POST', body: new FormData(f), headers: { 'X-DuoNid': '1' }, credentials: 'same-origin' })
			.then(function (r) { return r.json(); })
			.then(function (r) {
				if (!r.ok) throw new Error('refus');
				voir('.duonid-attente__champ,[data-texte-essai],[data-texte-connexion]', false);
				voir('.duonid-attente__ok', true);
				f.reset();
				var c = (window.duonidConsentement && window.duonidConsentement.lire()) || {};
				if (c.mesure && window.gtag) window.gtag('event', 'inscription_attente');
				if (c.pub && window.fbq) window.fbq('track', 'Lead');
			})
			.catch(function () { voir('.duonid-attente__erreur', true); })
			.finally(function () { b.disabled = false; });
	});
})();
