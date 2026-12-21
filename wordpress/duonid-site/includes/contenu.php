<?php
/**
 * Textes des pages créées à l'installation (français, tutoiement).
 * Écrits en blocs WordPress standard : tout reste modifiable dans l'éditeur.
 *
 * Règle : pas de faux avis, de faux chiffres ni de faux compteur.
 */

defined( 'ABSPATH' ) || exit;

/* --------------------------------------------------------------------------
 * Petits assembleurs de blocs
 * ----------------------------------------------------------------------- */

function duonid_b_attrs( $attrs ) {
	return $attrs ? ' ' . wp_json_encode( $attrs, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE ) : '';
}

function duonid_b_p( $html, $classe = '' ) {
	$a = $classe ? array( 'className' => $classe ) : array();
	$c = $classe ? ' class="' . esc_attr( $classe ) . '"' : '';
	return "<!-- wp:paragraph" . duonid_b_attrs( $a ) . " -->\n<p{$c}>{$html}</p>\n<!-- /wp:paragraph -->\n\n";
}

function duonid_b_h( $html, $niveau = 2, $classe = '' ) {
	$a = array();
	if ( 2 !== $niveau ) {
		$a['level'] = $niveau;
	}
	if ( $classe ) {
		$a['className'] = $classe;
	}
	$c = 'wp-block-heading' . ( $classe ? ' ' . $classe : '' );
	return "<!-- wp:heading" . duonid_b_attrs( $a ) . " -->\n<h{$niveau} class=\"{$c}\">{$html}</h{$niveau}>\n<!-- /wp:heading -->\n\n";
}

function duonid_b_groupe( $interieur, $classe = '', $pleine = false, $balise = 'div' ) {
	$a = array();
	if ( 'div' !== $balise ) {
		$a['tagName'] = $balise;
	}
	if ( $pleine ) {
		$a['align'] = 'full';
	}
	if ( $classe ) {
		$a['className'] = $classe;
	}
	$a['layout'] = array( 'type' => 'constrained' );
	$c = trim( 'wp-block-group ' . ( $pleine ? 'alignfull ' : '' ) . $classe );
	return "<!-- wp:group" . duonid_b_attrs( $a ) . " -->\n<{$balise} class=\"{$c}\">{$interieur}</{$balise}>\n<!-- /wp:group -->\n\n";
}

/**
 * @param array $boutons Liste de [ texte, lien, contour (bool) ].
 */
function duonid_b_boutons( $boutons ) {
	$sortie = "<!-- wp:buttons -->\n<div class=\"wp-block-buttons\">";
	foreach ( $boutons as $b ) {
		list( $texte, $lien ) = $b;
		$contour = ! empty( $b[2] );
		$a       = $contour ? array( 'className' => 'is-style-outline' ) : array();
		$sortie .= "<!-- wp:button" . duonid_b_attrs( $a ) . " -->\n<div class=\"wp-block-button" . ( $contour ? ' is-style-outline' : '' ) . "\"><a class=\"wp-block-button__link wp-element-button\" href=\"" . esc_attr( $lien ) . "\">{$texte}</a></div>\n<!-- /wp:button -->";
	}
	return $sortie . "</div>\n<!-- /wp:buttons -->\n\n";
}

function duonid_b_colonnes( $colonnes, $classe = '' ) {
	$a      = $classe ? array( 'className' => $classe ) : array();
	$sortie = "<!-- wp:columns" . duonid_b_attrs( $a ) . " -->\n<div class=\"wp-block-columns" . ( $classe ? ' ' . $classe : '' ) . "\">";
	foreach ( $colonnes as $col ) {
		$sortie .= "<!-- wp:column -->\n<div class=\"wp-block-column\">{$col}</div>\n<!-- /wp:column -->";
	}
	return $sortie . "</div>\n<!-- /wp:columns -->\n\n";
}

function duonid_b_liste( $elements ) {
	$sortie = "<!-- wp:list -->\n<ul class=\"wp-block-list\">";
	foreach ( $elements as $e ) {
		$sortie .= "<!-- wp:list-item -->\n<li>{$e}</li>\n<!-- /wp:list-item -->";
	}
	return $sortie . "</ul>\n<!-- /wp:list -->\n\n";
}

function duonid_b_question( $question, $reponse ) {
	return "<!-- wp:details -->\n<details class=\"wp-block-details\"><summary>{$question}</summary>" . duonid_b_p( $reponse ) . "</details>\n<!-- /wp:details -->\n\n";
}

function duonid_b_video( $vertical = false ) {
	$a = $vertical ? array( 'className' => 'is-style-vertical' ) : array();
	return "<!-- wp:video" . duonid_b_attrs( $a ) . " -->\n<figure class=\"wp-block-video" . ( $vertical ? ' is-style-vertical' : '' ) . "\"></figure>\n<!-- /wp:video -->\n\n";
}

function duonid_b_dyn( $nom, $attrs = array() ) {
	return "<!-- wp:{$nom}" . duonid_b_attrs( $attrs ) . " /-->\n\n";
}

function duonid_b_brouillon_juridique() {
	return duonid_b_p( '<strong>Brouillon à faire relire par un professionnel.</strong> Les passages entre crochets sont à compléter. Ne retire cette mention qu’après la relecture.', 'duonid-avertissement' );
}

/* --------------------------------------------------------------------------
 * Pages
 * ----------------------------------------------------------------------- */

/**
 * Pages d'une langue. Les liens internes sont relatifs à la racine de langue.
 *
 * @param string $l Code de langue, utilisé dans les liens (/fr/…).
 * @return array Liste de pages : cle, slug, titre, extrait, ordre, zone, modele, noindex, contenu.
 */
function duonid_pages_par_defaut( $l ) {
	$base  = wp_make_link_relative( home_url( '/' . $l . '/' ) );
	$jours = (int) duonid_reglage( 'essai_jours' );
	$accroche = $jours > 0 ? sprintf( 'Essayer gratuitement %d jours', $jours ) : 'Essayer gratuitement';
	$essai = $jours > 0 ? sprintf( '%d jours gratuits, sans engagement et sans carte bancaire.', $jours ) : 'Sans engagement.';

	$etapes = duonid_b_colonnes(
		array(
			duonid_b_p( '1', 'duonid-etape__num' ) . duonid_b_h( 'Tu proposes', 3 ) . duonid_b_p( 'Un échange de jour, une dépense, une activité. Quelques secondes suffisent.' ),
			duonid_b_p( '2', 'duonid-etape__num' ) . duonid_b_h( 'L’autre parent répond', 3 ) . duonid_b_p( 'Il reçoit un lien par message ou par e-mail, l’ouvre et répond d’un appui sur un bouton.' ),
			duonid_b_p( '3', 'duonid-etape__num' ) . duonid_b_h( 'Tout est noté', 3 ) . duonid_b_p( 'Le planning et les comptes se mettent à jour. L’historique reste, personne ne peut le réécrire.' ),
		),
		'duonid-etapes'
	);

	$cta_final = duonid_b_groupe(
		duonid_b_h( 'Prêt à essayer ?', 2 )
		. duonid_b_p( $essai )
		. duonid_b_boutons( array( array( $accroche, '#duonid-essai' ) ) ),
		'duonid-cta',
		true,
		'section'
	);

	$pages = array();

	/* Accueil ------------------------------------------------------------ */
	$pages[] = array(
		'cle'     => 'accueil',
		'slug'    => $l,
		'titre'   => 'Accueil',
		'extrait' => 'L’autre parent peut répondre depuis un simple lien, sans obligation d’installer l’application. Planning de garde, échanges de jours, dépenses des enfants.',
		'ordre'   => 0,
		'zone'    => 'aucune',
		'modele'  => 'page-accueil',
		'contenu' =>
			duonid_b_groupe(
				duonid_b_colonnes(
					array(
						duonid_b_p( 'L’appli qui simplifie la garde alternée', 'duonid-surtitre' )
						. duonid_b_h( 'L’autre parent peut répondre depuis un simple lien, sans obligation d’installer l’application.', 1 )
						. duonid_b_p( 'Il ouvre le lien reçu et répond en un geste.', 'duonid-sous-titre' )
						. duonid_b_boutons(
							array(
								array( $accroche, '#duonid-essai' ),
								array( 'Voir comment ça marche', $base . 'comment-ca-marche/', true ),
							)
						)
						. duonid_b_p( $essai, 'duonid-petit' ),
						duonid_b_dyn( 'duonid/demo', array( 'ecran' => 'ce-soir' ) ),
					),
					'duonid-hero__colonnes'
				),
				'duonid-hero',
				true,
				'section'
			)
			. duonid_b_groupe(
				duonid_b_colonnes(
					array(
						duonid_b_h( 'Voici ce que reçoit l’autre parent', 2 )
						. duonid_b_p( 'Un message avec un lien. Il l’ouvre, lit la demande et répond. Pas de compte à créer, pas d’appli à installer.' )
						. duonid_b_p( 'S’il le souhaite, il crée son compte plus tard et dispose des mêmes fonctions que toi.' )
						. duonid_b_p( 'Rien n’est validé par la simple ouverture du lien : une réponse demande toujours un appui sur un bouton.', 'duonid-petit' ),
						duonid_b_dyn( 'duonid/demo', array( 'ecran' => 'lien' ) ),
					),
					'duonid-demo__colonnes'
				),
				'duonid-section',
				true,
				'section'
			)
			. duonid_b_groupe(
				duonid_b_h( 'DuoNid en une minute', 2 )
				. duonid_b_video(),
				'duonid-section duonid-section--video',
				true,
				'section'
			)
			. duonid_b_groupe(
				duonid_b_h( 'Comment ça marche', 2 ) . $etapes,
				'duonid-section duonid-section--surface',
				true,
				'section'
			)
			. duonid_b_groupe(
				duonid_b_h( 'Tout ce qui concerne les enfants, au même endroit', 2 )
				. duonid_b_colonnes(
					array(
						duonid_b_h( 'Ce soir', 3 ) . duonid_b_p( 'Qui a les enfants ce soir, la prochaine passation et ce qui attend ta réponse.' ),
						duonid_b_h( 'Planning', 3 ) . duonid_b_p( 'Rythme de garde, vacances, échanges de jours. Rien ne change sans l’accord des deux.' ),
						duonid_b_h( 'Enfants', 3 ) . duonid_b_p( 'Activités, devoirs et infos utiles, partagés entre les deux maisons.' ),
						duonid_b_h( 'Argent', 3 ) . duonid_b_p( 'Dépenses des enfants, part de chacun et solde clair, calculé pour vous.' ),
					),
					'duonid-cartes'
				),
				'duonid-section',
				true,
				'section'
			)
			. duonid_b_groupe(
				duonid_b_h( 'Un prix simple', 2 )
				. duonid_b_dyn( 'duonid/prix' ),
				'duonid-section duonid-section--surface',
				true,
				'section'
			)
			. duonid_b_groupe(
				duonid_b_h( 'Nos engagements', 2 )
				. duonid_b_liste(
					array(
						'Aucun changement de garde ne s’applique sans l’accord des deux parents.',
						'L’historique des demandes et des réponses ne peut pas être modifié.',
						'Si l’abonnement s’arrête, vos données restent consultables et exportables, pour les deux parents.',
						'Aucun pixel publicitaire dans l’application.',
					)
				),
				'duonid-section',
				true,
				'section'
			)
			. $cta_final,
	);

	/* Comment ça marche -------------------------------------------------- */
	$pages[] = array(
		'cle'     => 'comment',
		'slug'    => 'comment-ca-marche',
		'titre'   => 'Comment ça marche',
		'extrait' => 'Tu proposes, l’autre parent répond depuis un simple lien, tout est noté. Découvre DuoNid en trois étapes.',
		'ordre'   => 1,
		'zone'    => '',
		'contenu' =>
			duonid_b_p( 'DuoNid organise la garde alternée entre deux maisons : planning, échanges de jours, dépenses et infos sur les enfants.', 'duonid-sous-titre' )
			. $etapes
			. duonid_b_h( 'L’autre parent n’a pas l’appli ?', 2 )
			. duonid_b_p( 'Ce n’est pas un problème. Il reçoit chaque demande par un lien, l’ouvre dans son navigateur et répond en un geste. La première fois, il confirme son e-mail ; ensuite, les demandes lui arrivent directement.' )
			. duonid_b_dyn( 'duonid/demo', array( 'ecran' => 'lien' ) )
			. duonid_b_h( 'En vidéo', 2 )
			. duonid_b_video()
			. duonid_b_h( 'Ce que tu peux faire', 2 )
			. duonid_b_liste(
				array(
					'Proposer un échange de jour ou une période de vacances.',
					'Ajouter une dépense pour les enfants et demander la part de l’autre.',
					'Noter une activité, un devoir ou une info utile.',
					'Retrouver l’historique de tout ce qui a été demandé et accepté.',
				)
			)
			. duonid_b_boutons( array( array( $accroche, '#duonid-essai' ) ) ),
	);

	/* Prix --------------------------------------------------------------- */
	$pages[] = array(
		'cle'     => 'prix',
		'slug'    => 'prix',
		'titre'   => 'Prix',
		'extrait' => 'Un abonnement par famille, mensuel ou annuel, partageable entre les deux parents. Essai gratuit sans engagement.',
		'ordre'   => 2,
		'zone'    => '',
		'contenu' =>
			duonid_b_p( 'Un seul abonnement par famille. L’autre parent accède à tout, même s’il ne paie pas.', 'duonid-sous-titre' )
			. duonid_b_dyn( 'duonid/prix', array( 'align' => 'wide' ) )
			. duonid_b_h( 'Questions sur le prix', 2 )
			. duonid_b_question( 'Comment fonctionne le partage entre parents ?', 'En mensuel, chaque parent peut payer la moitié, si les deux acceptent. Si l’un arrête, l’autre est prévenu et choisit s’il veut continuer seul. Aucun prélèvement n’augmente sans son accord.' )
			. duonid_b_question( 'Puis-je passer du mensuel à l’annuel ?', 'Oui, à tout moment. Le montant exact s’affiche avant que tu valides. L’annuel est payé par un seul parent.' )
			. duonid_b_question( 'Que se passe-t-il si j’arrête l’abonnement ?', 'Tu arrêtes en ligne, en quelques clics. Vos données restent consultables et exportables pour les deux parents.' )
			. duonid_b_question( 'J’ai des enfants avec deux personnes différentes.', 'Chaque famille a son propre espace et son propre abonnement. Tu peux le partager avec l’autre parent de cette famille, ou le payer toi-même.' )
			. duonid_b_question( 'Faut-il une carte bancaire pour l’essai ?', 'Non. ' . $essai ),
	);

	/* Questions fréquentes ----------------------------------------------- */
	$pages[] = array(
		'cle'     => 'faq',
		'slug'    => 'questions-frequentes',
		'titre'   => 'Questions fréquentes',
		'extrait' => 'Réponses aux questions sur DuoNid : l’autre parent sans appli, l’essai, le prix, les données.',
		'ordre'   => 3,
		'zone'    => '',
		'contenu' =>
			duonid_b_question( 'L’autre parent doit-il installer l’application ?', 'Non. L’autre parent peut répondre depuis un simple lien, sans obligation d’installer l’application. Il reçoit le lien par message ou par e-mail, l’ouvre et répond en un geste. S’il le souhaite, il crée son compte et dispose des mêmes fonctions.' )
			. duonid_b_question( 'Une demande peut-elle être acceptée par erreur ?', 'Non. Ouvrir le lien ne valide rien : une réponse demande toujours un appui sur un bouton.' )
			. duonid_b_question( 'Un changement de garde peut-il être imposé ?', 'Non. Aucun changement de garde, de période ou de rythme ne s’applique sans l’accord des deux parents.' )
			. duonid_b_question( 'Peut-on modifier l’historique ?', 'Non. Chaque demande, réponse et paiement est ajouté à l’historique. Une correction crée une nouvelle ligne, l’ancienne reste visible.' )
			. duonid_b_question( 'Combien coûte DuoNid ?', 'Les prix sont sur la page <a href="' . esc_attr( $base . 'prix/' ) . '">Prix</a>. Un abonnement par famille, mensuel ou annuel, partageable en mensuel.' )
			. duonid_b_question( 'Y a-t-il un essai gratuit ?', 'Oui. ' . $essai )
			. duonid_b_question( 'Que deviennent nos données si on arrête ?', 'Elles restent consultables et exportables pour les deux parents.' )
			. duonid_b_question( 'DuoNid donne-t-il des conseils juridiques ?', 'Non. DuoNid aide à s’organiser. Pour une question de droit, adresse-toi à un avocat ou à un médiateur familial.' ),
	);

	/* Blog --------------------------------------------------------------- */
	$pages[] = array(
		'cle'     => 'blog',
		'slug'    => 'blog',
		'titre'   => 'Blog',
		'extrait' => 'Conseils pratiques pour organiser la garde alternée sereinement.',
		'ordre'   => 4,
		'zone'    => '',
		'contenu' =>
			'<!-- wp:query {"queryId":1,"query":{"perPage":10,"pages":0,"offset":0,"postType":"post","order":"desc","orderBy":"date","author":"","search":"","exclude":[],"sticky":"","inherit":false},"className":"duonid-blog"} -->' . "\n"
			. '<div class="wp-block-query duonid-blog"><!-- wp:post-template -->' . "\n"
			. '<!-- wp:post-title {"level":2,"isLink":true} /-->' . "\n\n"
			. '<!-- wp:post-date /-->' . "\n\n"
			. '<!-- wp:post-excerpt /-->' . "\n"
			. '<!-- /wp:post-template -->' . "\n\n"
			. '<!-- wp:query-pagination -->' . "\n"
			. '<!-- wp:query-pagination-previous /-->' . "\n\n"
			. '<!-- wp:query-pagination-numbers /-->' . "\n\n"
			. '<!-- wp:query-pagination-next /-->' . "\n"
			. '<!-- /wp:query-pagination -->' . "\n\n"
			. '<!-- wp:query-no-results -->' . "\n"
			. duonid_b_p( 'Les premiers articles arrivent bientôt.' )
			. '<!-- /wp:query-no-results --></div>' . "\n"
			. '<!-- /wp:query -->',
	);

	/* Contact ------------------------------------------------------------ */
	$pages[] = array(
		'cle'     => 'contact',
		'slug'    => 'contact',
		'titre'   => 'Contact',
		'extrait' => 'Une question sur DuoNid ? Écris-nous.',
		'ordre'   => 5,
		'zone'    => '',
		'contenu' =>
			duonid_b_p( 'Une question, une idée, un souci ? Écris-nous, on te répond par e-mail.', 'duonid-sous-titre' )
			. duonid_b_p( 'Avant d’écrire, la réponse est peut-être dans les <a href="' . esc_attr( $base . 'questions-frequentes/' ) . '">questions fréquentes</a>.' )
			. duonid_b_dyn( 'duonid/contact' ),
	);

	/* Page d'arrivée pour les publicités --------------------------------- */
	$pages[] = array(
		'cle'     => 'arrivee',
		'slug'    => 'essai',
		'titre'   => 'Essai gratuit',
		'extrait' => 'L’appli qui simplifie la garde alternée. ' . $essai,
		'ordre'   => 9,
		'zone'    => 'aucune',
		'modele'  => 'page-arrivee',
		'noindex' => true,
		'contenu' =>
			duonid_b_groupe(
				duonid_b_colonnes(
					array(
						duonid_b_h( 'L’appli qui simplifie la garde alternée', 1 )
						. duonid_b_p( 'L’autre parent peut répondre depuis un simple lien, sans obligation d’installer l’application. Il ouvre le lien reçu et répond en un geste.', 'duonid-sous-titre' )
						. duonid_b_boutons( array( array( $accroche, '#duonid-essai' ) ) )
						. duonid_b_p( $essai, 'duonid-petit' ),
						duonid_b_video( true ),
					),
					'duonid-hero__colonnes'
				),
				'duonid-hero',
				true,
				'section'
			)
			. duonid_b_groupe( $etapes, 'duonid-section', true, 'section' )
			. duonid_b_groupe( duonid_b_dyn( 'duonid/prix' ), 'duonid-section duonid-section--surface', true, 'section' )
			. $cta_final,
	);

	/* Pages légales (brouillons à faire relire) -------------------------- */
	$pages[] = array(
		'cle'     => 'mentions',
		'slug'    => 'mentions-legales',
		'titre'   => 'Mentions légales',
		'ordre'   => 10,
		'zone'    => 'legal',
		'contenu' =>
			duonid_b_brouillon_juridique()
			. duonid_b_h( 'Éditeur du site', 2 )
			. duonid_b_p( 'Le site et l’application DuoNid sont édités par Hamid Dibarh, entrepreneur individuel (EI), nom commercial COSMARTIS, SIRET 802 301 317 00029, 21 rue Taffin, 59970 Fresnes-sur-Escaut, France.' )
			. duonid_b_p( 'TVA : [numéro de TVA intracommunautaire, ou mention « TVA non applicable, art. 293 B du CGI » si franchise en base, à compléter].<br>Directeur de la publication : Hamid Dibarh.<br>Contact : support@duonid.com, ou la page Contact.' )
			. duonid_b_h( 'Hébergement', 2 )
			. duonid_b_p( 'Hostinger International Ltd., 61 Lordou Vironos Street, 6023 Larnaca, Chypre.' )
			. duonid_b_h( 'Propriété intellectuelle', 2 )
			. duonid_b_p( 'Le nom DuoNid, le logo, les textes et les visuels du site sont protégés. Toute reproduction sans accord écrit est interdite.' )
			. duonid_b_h( 'Données personnelles', 2 )
			. duonid_b_p( 'Voir la page Confidentialité.' ),
	);
	$pages[] = array(
		'cle'     => 'confidentialite',
		'slug'    => 'confidentialite',
		'titre'   => 'Confidentialité',
		'ordre'   => 11,
		'zone'    => 'legal',
		'contenu' =>
			duonid_b_brouillon_juridique()
			. duonid_b_p( 'Cette page concerne le site public. L’application a sa propre politique de confidentialité, présentée à l’inscription.' )
			. duonid_b_h( 'Responsable du traitement', 2 )
			. duonid_b_p( 'Hamid Dibarh, entrepreneur individuel (EI), nom commercial COSMARTIS, SIRET 802 301 317 00029, 21 rue Taffin, 59970 Fresnes-sur-Escaut, France. Contact : support@duonid.com.' )
			. duonid_b_h( 'Données collectées sur ce site', 2 )
			. duonid_b_liste(
				array(
					'Formulaire de contact : prénom, e-mail et message. Ils sont envoyés par e-mail pour te répondre et ne sont pas conservés sur le site. Base : notre intérêt légitime à répondre à ta demande. Durée de conservation des e-mails : [à préciser].',
					'Liste d’attente : e-mail et prénom (facultatif), pour te prévenir du lancement de l’application. Base : ton consentement. Effacés après l’envoi de ce message, ou sur simple demande.',
					'Newsletter : e-mail et prénom (facultatif), pour t’envoyer les nouvelles de DuoNid. Base : ton consentement (case à cocher). Gardés jusqu’à ta désinscription, possible depuis chaque e-mail. Outil d’envoi : Brevo (Sendinblue SAS, France).',
					'Démo par e-mail : e-mail et prénom (facultatif), pour t’envoyer la démo puis quelques e-mails de présentation (4 au plus, sur 8 jours). Base : ton consentement (case à cocher). Gardés jusqu’à ta désinscription, possible depuis chaque e-mail. Outil d’envoi : Brevo. Ton navigateur retient seulement que la fenêtre a déjà été affichée.',
					'Mesure d’audience et publicité : seulement si tu acceptes, voir la page Cookies.',
					'Journaux techniques de l’hébergeur (adresse IP, date) : sécurité du site, [durée à préciser].',
				)
			)
			. duonid_b_h( 'Tes droits', 2 )
			. duonid_b_p( 'Tu peux demander l’accès, la correction ou l’effacement de tes données, et t’opposer à leur utilisation, via la page Contact. Tu peux aussi saisir la CNIL (cnil.fr).' )
			. duonid_b_h( 'Prestataires', 2 )
			. duonid_b_p( 'Hostinger International Ltd. (hébergement, Chypre, Union européenne). [Outil d’e-mail, Google et Meta si activés : à compléter.]' ),
	);
	$pages[] = array(
		'cle'     => 'conditions',
		'slug'    => 'cgv',
		'titre'   => 'Conditions générales de vente',
		'ordre'   => 12,
		'zone'    => 'legal',
		'contenu' =>
			duonid_b_brouillon_juridique()
			. duonid_b_h( '1. Qui vend', 2 )
			. duonid_b_p( 'Le service DuoNid est vendu par Hamid Dibarh, entrepreneur individuel (EI), nom commercial COSMARTIS, SIRET 802 301 317 00029, 21 rue Taffin, 59970 Fresnes-sur-Escaut, France. Contact : support@duonid.com.' )
			. duonid_b_p( 'Ces conditions s’appliquent à tout abonnement souscrit par un particulier. La version acceptée lors de la souscription est conservée avec sa date.' )
			. duonid_b_h( '2. Le service', 2 )
			. duonid_b_p( 'DuoNid est une application web qui aide deux parents séparés à organiser la garde des enfants : planning, échanges de jours, dépenses, informations utiles. L’autre parent peut répondre depuis un simple lien, sans obligation d’installer l’application. DuoNid ne donne pas de conseil juridique.' )
			. duonid_b_h( '3. Essai gratuit', 2 )
			. duonid_b_p( 'Chaque famille bénéficie d’un essai gratuit de ' . (int) $jours . ' jours, sans engagement et sans carte bancaire. Aucun paiement n’est demandé pendant l’essai. À la fin de l’essai, l’abonnement ne démarre que si tu le choisis.' )
			. duonid_b_h( '4. Prix', 2 )
			. duonid_b_p( 'Les prix sont ceux affichés sur la page Prix au moment de la souscription, toutes taxes comprises, pour ton pays. Un abonnement couvre une famille (un groupe de coparents). En mensuel, les deux parents peuvent partager le prix à parts égales si les deux l’acceptent. L’annuel est payé par un seul parent. L’autre parent accède à tout, même s’il ne paie pas.' )
			. duonid_b_p( 'Un prélèvement en cours n’est jamais augmenté sans ton accord. Si l’autre parent arrête de partager, tu es prévenu et tu choisis de continuer seul ou non.' )
			. duonid_b_h( '5. Paiement', 2 )
			. duonid_b_p( 'Le paiement se fait par carte bancaire, via notre prestataire de paiement sécurisé [Stripe, à confirmer]. Une facture est disponible dans ton espace après chaque paiement.' )
			. duonid_b_h( '6. Durée et renouvellement', 2 )
			. duonid_b_p( 'L’abonnement mensuel se renouvelle chaque mois, l’abonnement annuel chaque année. Avant chaque renouvellement annuel, tu reçois un e-mail avec la date, le montant et un lien pour arrêter, [entre trois mois et un mois avant l’échéance, délai à faire valider].' )
			. duonid_b_p( 'Tu peux passer du mensuel à l’annuel à tout moment ; le montant exact s’affiche avant ta validation.' )
			. duonid_b_h( '7. Remboursement sous 14 jours', 2 )
			. duonid_b_p( 'Tu disposes de 14 jours à compter de ton premier paiement (mensuel ou annuel) pour demander son remboursement intégral, sans avoir à te justifier. Il suffit d’écrire à support@duonid.com ou d’utiliser la page Contact, en indiquant l’e-mail de ton compte.' )
			. duonid_b_p( 'Le remboursement est fait sur le moyen de paiement utilisé, au plus tard 14 jours après la réception de ta demande. L’abonnement s’arrête alors, et vos données restent consultables et exportables.' )
			. duonid_b_p( 'Ce droit couvre aussi le droit de rétractation prévu par le Code de la consommation pour les contrats conclus à distance. [Formulaire type de rétractation à ajouter si le juriste le demande.]' )
			. duonid_b_h( '8. Résiliation', 2 )
			. duonid_b_p( 'Tu peux arrêter ton abonnement en ligne, en quelques clics, depuis ton espace. L’arrêt prend effet à la fin de la période déjà payée. Après l’arrêt, les deux parents gardent l’accès à leurs données en lecture et peuvent les exporter.' )
			. duonid_b_h( '9. Disponibilité et responsabilité', 2 )
			. duonid_b_p( 'Nous faisons notre possible pour que le service soit disponible en continu, sauf maintenance ou incident. [Limites de responsabilité à compléter par le juriste.]' )
			. duonid_b_h( '10. Données personnelles', 2 )
			. duonid_b_p( 'Le traitement des données est décrit dans la politique de confidentialité de l’application, présentée à l’inscription.' )
			. duonid_b_h( '11. Litiges', 2 )
			. duonid_b_p( 'Ces conditions sont soumises au droit français. En cas de désaccord, écris-nous d’abord : nous cherchons une solution à l’amiable. Tu peux aussi recourir gratuitement au médiateur de la consommation : [nom et adresse du médiateur à compléter].' ),
	);
	$pages[] = array(
		'cle'     => 'cookies',
		'slug'    => 'cookies',
		'titre'   => 'Cookies',
		'ordre'   => 13,
		'zone'    => 'legal',
		'contenu' =>
			duonid_b_brouillon_juridique()
			. duonid_b_p( 'Aucun outil de mesure ni de publicité n’est chargé avant ton accord. « Tout refuser » est aussi simple que « Tout accepter ».' )
			. duonid_b_liste(
				array(
					'<strong>duonid_consent</strong> : garde ton choix pendant 6 mois. Nécessaire, déposé dans tous les cas.',
					'<strong>Google Analytics</strong> (_ga, _ga_*) : mesure des visites, seulement si tu acceptes la mesure d’audience. [Durée à vérifier.]',
					'<strong>Google Ads</strong> (_gcl_*) et <strong>Meta</strong> (_fbp) : efficacité des publicités, seulement si tu acceptes la publicité. [Durée à vérifier.]',
				)
			)
			. duonid_b_p( '<a href="#duonid-cookies">Changer mon choix</a>' ),
	);

	return $pages;
}
