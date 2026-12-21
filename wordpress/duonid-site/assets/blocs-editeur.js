/* Aperçu des blocs DuoNid dans l'éditeur (rendu par le serveur, sans compilation). */
(function (wp) {
	var el = wp.element.createElement;
	var SSR = wp.serverSideRender;
	var Inspector = wp.blockEditor.InspectorControls;
	var useBlockProps = wp.blockEditor.useBlockProps;
	var PanelBody = wp.components.PanelBody;
	var SelectControl = wp.components.SelectControl;
	var Placeholder = wp.components.Placeholder;

	function apercu(nom, vide) {
		return function (props) {
			return el('div', useBlockProps(),
				nom === 'duonid/menu' && el(Inspector, null,
					el(PanelBody, { title: 'Menu' },
						el(SelectControl, {
							label: 'Zone',
							value: props.attributes.zone,
							options: [
								{ label: 'Menu principal', value: 'principal' },
								{ label: 'Pages légales (pied de page)', value: 'legal' },
								{ label: 'Choix de la langue', value: 'langues' }
							],
							onChange: function (v) { props.setAttributes({ zone: v }); }
						})
					)
				),
				nom === 'duonid/demo' && el(Inspector, null,
					el(PanelBody, { title: 'Écran' },
						el(SelectControl, {
							label: 'Écran affiché',
							value: props.attributes.ecran,
							options: [
								{ label: 'Lien reçu par l’autre parent (interactif)', value: 'lien' },
								{ label: 'Écran « Ce soir » de l’application', value: 'ce-soir' }
							],
							onChange: function (v) { props.setAttributes({ ecran: v }); }
						})
					)
				),
				el(SSR, {
					block: nom,
					attributes: props.attributes,
					EmptyResponsePlaceholder: function () { return el(Placeholder, { label: vide }); }
				})
			);
		};
	}

	var blocs = {
		'duonid/menu': { title: 'Menu DuoNid', icon: 'menu', vide: 'Menu DuoNid (rempli selon la langue de la page)', attributes: { zone: { type: 'string', default: 'principal' } } },
		'duonid/prix': { title: 'Prix DuoNid', icon: 'tag', vide: 'Prix DuoNid' },
		'duonid/demo': { title: 'Démonstration DuoNid', icon: 'smartphone', vide: 'Démonstration', attributes: { ecran: { type: 'string', default: 'lien' } } },
		'duonid/contact': { title: 'Formulaire de contact DuoNid', icon: 'email', vide: 'Formulaire de contact' },
		'duonid/newsletter': { title: 'Newsletter DuoNid', icon: 'email-alt', vide: 'Newsletter (s’affiche quand Brevo est réglé dans Réglages › DuoNid)' }
	};
	Object.keys(blocs).forEach(function (nom) {
		var b = blocs[nom];
		wp.blocks.registerBlockType(nom, {
			apiVersion: 3,
			title: b.title,
			icon: b.icon,
			category: 'widgets',
			attributes: b.attributes || {},
			edit: apercu(nom, b.vide),
			save: function () { return null; }
		});
	});
})(window.wp);
