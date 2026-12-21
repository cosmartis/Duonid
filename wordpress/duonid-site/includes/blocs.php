<?php
/**
 * Blocs dynamiques : menus selon la langue, grille de prix par pays, formulaire de contact.
 * Ils marchent avec n'importe quel thème de blocs.
 */

defined( 'ABSPATH' ) || exit;

add_action( 'init', function () {
	wp_register_script(
		'duonid-blocs-editeur',
		DUONID_SITE_URL . 'assets/blocs-editeur.js',
		array( 'wp-blocks', 'wp-element', 'wp-server-side-render', 'wp-block-editor', 'wp-components', 'wp-i18n' ),
		DUONID_SITE_VERSION,
		true
	);
	wp_register_style( 'duonid-blocs', DUONID_SITE_URL . 'assets/blocs.css', array(), DUONID_SITE_VERSION );
	wp_register_script( 'duonid-prix', DUONID_SITE_URL . 'assets/prix.js', array(), DUONID_SITE_VERSION, array( 'in_footer' => true, 'strategy' => 'defer' ) );

	$commun = array(
		'api_version'   => 3,
		'category'      => 'widgets',
		'editor_script' => 'duonid-blocs-editeur',
		'style'         => 'duonid-blocs',
	);

	register_block_type(
		'duonid/menu',
		$commun + array(
			'title'           => __( 'Menu DuoNid', 'duonid-site' ),
			'attributes'      => array(
				'zone' => array(
					'type'    => 'string',
					'default' => 'principal',
				),
			),
			'supports'        => array( 'html' => false ),
			'render_callback' => 'duonid_bloc_menu',
		)
	);
	register_block_type(
		'duonid/prix',
		$commun + array(
			'title'           => __( 'Prix DuoNid', 'duonid-site' ),
			'supports'        => array( 'html' => false, 'align' => array( 'wide' ) ),
			'view_script'     => 'duonid-prix',
			'render_callback' => 'duonid_bloc_prix',
		)
	);
	wp_register_script( 'duonid-demo', DUONID_SITE_URL . 'assets/demo.js', array(), DUONID_SITE_VERSION, array( 'in_footer' => true, 'strategy' => 'defer' ) );
	register_block_type(
		'duonid/demo',
		$commun + array(
			'title'           => __( 'Démonstration DuoNid', 'duonid-site' ),
			'attributes'      => array(
				'ecran' => array(
					'type'    => 'string',
					'default' => 'lien',
				),
			),
			'supports'        => array( 'html' => false ),
			'view_script'     => 'duonid-demo',
			'render_callback' => 'duonid_bloc_demo',
		)
	);
	register_block_type(
		'duonid/contact',
		$commun + array(
			'title'           => __( 'Formulaire de contact DuoNid', 'duonid-site' ),
			'supports'        => array( 'html' => false ),
			'render_callback' => 'duonid_bloc_contact',
		)
	);
} );

/**
 * Pages enfants de la racine de langue, pour une zone de menu.
 */
function duonid_pages_zone( $zone, $langue = null ) {
	$langue = $langue ? $langue : duonid_langue_courante();
	$racine = duonid_racine_langue( $langue );
	if ( ! $racine ) {
		return array();
	}
	$pages = get_pages(
		array(
			'parent'      => $racine,
			'sort_column' => 'menu_order,post_title',
			'post_status' => 'publish',
		)
	);
	return array_values(
		array_filter(
			$pages,
			function ( $p ) use ( $zone ) {
				$z = (string) get_post_meta( $p->ID, '_duonid_zone', true );
				return 'principal' === $zone ? '' === $z : $zone === $z;
			}
		)
	);
}

function duonid_bloc_menu( $attr ) {
	$zone   = $attr['zone'] ?? 'principal';
	$actuel = is_singular() ? get_queried_object_id() : 0;
	$items  = array();

	if ( 'langues' === $zone ) {
		$publiees = duonid_langues( true );
		if ( count( $publiees ) < 2 ) {
			return '';
		}
		$trad    = is_singular() ? duonid_traductions( $actuel ) : array();
		$courant = duonid_langue_courante();
		foreach ( $publiees as $code => $l ) {
			$url     = isset( $trad[ $code ] ) ? get_permalink( $trad[ $code ] ) : duonid_url_langue( $code );
			$items[] = sprintf(
				'<li><a href="%s" hreflang="%s" lang="%s"%s>%s</a></li>',
				esc_url( $url ),
				esc_attr( $code ),
				esc_attr( $code ),
				$code === $courant ? ' aria-current="true"' : '',
				esc_html( $l['nom'] )
			);
		}
		return '<nav class="duonid-menu duonid-menu--langues" aria-label="' . esc_attr__( 'Langue', 'duonid-site' ) . '"><ul>' . implode( '', $items ) . '</ul></nav>';
	}

	foreach ( duonid_pages_zone( 'legal' === $zone ? 'legal' : 'principal' ) as $p ) {
		$items[] = sprintf(
			'<li><a href="%s"%s>%s</a></li>',
			esc_url( get_permalink( $p ) ),
			$p->ID === $actuel ? ' aria-current="page"' : '',
			esc_html( get_the_title( $p ) )
		);
	}
	if ( 'principal' === $zone && $items ) {
		// Sur téléphone, « Se connecter » passe dans le menu (le thème le montre seulement là).
		array_unshift( $items, '<li class="duonid-menu__connexion"><a href="#duonid-connexion">' . esc_html__( 'Se connecter', 'duonid-site' ) . '</a></li>' );
	}
	if ( 'legal' === $zone ) {
		$r = duonid_reglage();
		if ( $r['ga4'] || $r['google_ads'] || $r['meta_pixel'] ) {
			$items[] = '<li><a href="#duonid-cookies">' . esc_html__( 'Gérer les cookies', 'duonid-site' ) . '</a></li>';
		}
	}
	if ( ! $items ) {
		return '';
	}
	$label = 'legal' === $zone ? __( 'Informations légales', 'duonid-site' ) : __( 'Menu principal', 'duonid-site' );
	return '<nav class="duonid-menu duonid-menu--' . esc_attr( $zone ) . '" aria-label="' . esc_attr( $label ) . '"><ul>' . implode( '', $items ) . '</ul></nav>';
}

/**
 * Valeurs affichées pour un pays.
 */
function duonid_prix_affiches( $p ) {
	$locale = duonid_locale_courante();
	$m      = (int) $p['mensuel'];
	$a      = (int) $p['annuel'];
	return array(
		'mensuel'  => duonid_format_montant( $m, $p['devise'], $locale ),
		'moitie'   => duonid_format_montant( (int) round( $m / 2 ), $p['devise'], $locale ),
		'annuel'   => duonid_format_montant( $a, $p['devise'], $locale ),
		'douze'    => duonid_format_montant( $m * 12, $p['devise'], $locale ),
		'economie' => $m * 12 > $a,
	);
}

function duonid_bloc_prix() {
	$tous = (array) duonid_reglage( 'pays' );
	if ( ! $tous ) {
		return '';
	}
	$defaut = duonid_pays_de_langue();
	$donnees = array();
	foreach ( $tous as $p ) {
		$donnees[ $p['code'] ] = duonid_prix_affiches( $p );
	}
	$v     = $donnees[ $defaut['code'] ];
	$jours = (int) duonid_reglage( 'essai_jours' );

	ob_start();
	?>
	<div class="duonid-prix" data-prix="<?php echo esc_attr( wp_json_encode( $donnees ) ); ?>">
		<?php if ( count( $tous ) > 1 ) : ?>
			<p class="duonid-prix__pays">
				<label><?php esc_html_e( 'Prix pour :', 'duonid-site' ); ?>
					<select>
						<?php foreach ( $tous as $p ) : ?>
							<option value="<?php echo esc_attr( $p['code'] ); ?>" <?php selected( $p['code'], $defaut['code'] ); ?>><?php echo esc_html( $p['nom'] ); ?></option>
						<?php endforeach; ?>
					</select>
				</label>
			</p>
		<?php endif; ?>
		<div class="duonid-prix__grille">
			<div class="duonid-prix__carte duonid-prix__carte--avant">
				<p class="duonid-prix__badge"><?php esc_html_e( 'Le plus avantageux', 'duonid-site' ); ?></p>
				<p class="duonid-prix__nom"><?php esc_html_e( 'Annuel', 'duonid-site' ); ?></p>
				<p class="duonid-prix__montant"><span data-v="annuel"><?php echo esc_html( $v['annuel'] ); ?></span> <small><?php esc_html_e( 'par an et par famille', 'duonid-site' ); ?></small></p>
				<p class="duonid-prix__calcul" <?php echo $v['economie'] ? '' : 'hidden'; ?>>
					<?php
					printf(
						/* translators: 1: prix annuel, 2: douze mois au prix mensuel */
						esc_html__( '%1$s au lieu de %2$s', 'duonid-site' ),
						'<span data-v="annuel">' . esc_html( $v['annuel'] ) . '</span>',
						'<s data-v="douze">' . esc_html( $v['douze'] ) . '</s>'
					);
					?>
				</p>
				<ul>
					<li><?php esc_html_e( 'Payé par un seul parent', 'duonid-site' ); ?></li>
					<li><?php esc_html_e( 'L’autre parent accède à tout, même sans payer', 'duonid-site' ); ?></li>
				</ul>
				<div class="wp-block-button"><a class="wp-block-button__link wp-element-button" href="#duonid-essai"><?php echo esc_html( duonid_texte_essai() ); ?></a></div>
			</div>
			<div class="duonid-prix__carte">
				<p class="duonid-prix__nom"><?php esc_html_e( 'Mensuel', 'duonid-site' ); ?></p>
				<p class="duonid-prix__montant"><span data-v="mensuel"><?php echo esc_html( $v['mensuel'] ); ?></span> <small><?php esc_html_e( 'par mois et par famille', 'duonid-site' ); ?></small></p>
				<p class="duonid-prix__calcul">
					<?php
					printf(
						/* translators: %s: moitié du prix mensuel */
						esc_html__( 'ou %s par parent si les deux acceptent de partager', 'duonid-site' ),
						'<span data-v="moitie">' . esc_html( $v['moitie'] ) . '</span>'
					);
					?>
				</p>
				<ul>
					<li><?php esc_html_e( 'Sans engagement', 'duonid-site' ); ?></li>
					<li><?php esc_html_e( 'Passage à l’annuel à tout moment', 'duonid-site' ); ?></li>
				</ul>
				<div class="wp-block-button is-style-outline"><a class="wp-block-button__link wp-element-button" href="#duonid-essai"><?php echo esc_html( duonid_texte_essai() ); ?></a></div>
			</div>
		</div>
		<p class="duonid-prix__note">
			<?php
			if ( $jours > 0 ) {
				printf(
					/* translators: %d: nombre de jours */
					esc_html__( 'Essai de %d jours sans engagement, sans carte bancaire.', 'duonid-site' ),
					(int) $jours
				);
				echo ' ';
			}
			esc_html_e( 'Résiliation en ligne en quelques clics. Si l’abonnement s’arrête, vos données restent consultables et exportables.', 'duonid-site' );
			?>
		</p>
	</div>
	<?php
	return ob_get_clean();
}

/**
 * Démonstration : écran « Ce soir » de l'application, ou lien reçu par l'autre parent.
 * Données d'exemple affichées comme telles.
 */
function duonid_bloc_demo( $attr ) {
	$ecran  = 'ce-soir' === ( $attr['ecran'] ?? '' ) ? 'ce-soir' : 'lien';
	$autre  = __( 'Camille', 'duonid-site' );
	ob_start();
	?>
	<figure class="duonid-demo duonid-demo--<?php echo esc_attr( $ecran ); ?>">
		<div class="duonid-demo__tel">
		<?php if ( 'ce-soir' === $ecran ) :
			$jours = array( __( 'lun.', 'duonid-site' ), __( 'mar.', 'duonid-site' ), __( 'mer.', 'duonid-site' ), __( 'jeu.', 'duonid-site' ), __( 'ven.', 'duonid-site' ), __( 'sam.', 'duonid-site' ), __( 'dim.', 'duonid-site' ) );
			$qui   = array( 1, 1, 2, 2, 1, 1, 1 );
			?>
			<div class="duonid-demo__entete">
				<p class="duonid-demo__petit"><?php esc_html_e( 'Ce soir', 'duonid-site' ); ?></p>
				<p class="duonid-demo__titre"><?php esc_html_e( 'Les enfants sont chez toi', 'duonid-site' ); ?></p>
			</div>
			<div class="duonid-demo__corps">
				<div class="duonid-demo__semaine" aria-hidden="true">
					<?php foreach ( $jours as $i => $j ) : ?>
						<span class="p<?php echo (int) $qui[ $i ]; ?><?php echo 2 === $i ? ' attente' : ''; ?><?php echo 0 === $i ? ' auj' : ''; ?>"><?php echo esc_html( $j ); ?><b><?php echo (int) ( 12 + $i ); ?></b></span>
					<?php endforeach; ?>
				</div>
				<p class="duonid-demo__legende"><span class="p1"></span><?php esc_html_e( 'Toi', 'duonid-site' ); ?> <span class="p2"></span><?php echo esc_html( $autre ); ?></p>
				<div class="duonid-demo__carte">
					<p><strong><?php echo esc_html( sprintf( __( '%s attend ta réponse', 'duonid-site' ), $autre ) ); ?></strong></p>
					<p><?php esc_html_e( 'Échange du mercredi 14', 'duonid-site' ); ?></p>
				</div>
				<div class="duonid-demo__carte">
					<p><strong><?php esc_html_e( 'Prochain relais', 'duonid-site' ); ?></strong></p>
					<p><?php esc_html_e( 'Vendredi, 16 h 30, à l’école', 'duonid-site' ); ?></p>
				</div>
			</div>
			<div class="duonid-demo__onglets" aria-hidden="true">
				<span class="actif"><?php esc_html_e( 'Ce soir', 'duonid-site' ); ?></span><span><?php esc_html_e( 'Planning', 'duonid-site' ); ?></span><span><?php esc_html_e( 'Enfants', 'duonid-site' ); ?></span><span><?php esc_html_e( 'Argent', 'duonid-site' ); ?></span><span><?php esc_html_e( 'Aide', 'duonid-site' ); ?></span>
			</div>
		<?php else : ?>
			<div class="duonid-demo__corps duonid-demo__corps--lien">
				<p class="duonid-demo__petit"><?php echo esc_html( sprintf( __( 'Lien reçu de %s', 'duonid-site' ), $autre ) ); ?></p>
				<div class="duonid-demo__question" data-etape="question">
					<p class="duonid-demo__titre"><?php echo esc_html( sprintf( __( '%s te propose de garder les enfants mercredi 14. D’accord ?', 'duonid-site' ), $autre ) ); ?></p>
					<div class="duonid-demo__boutons">
						<button type="button" data-reponse="oui"><?php esc_html_e( 'Oui', 'duonid-site' ); ?></button>
						<button type="button" data-reponse="non"><?php esc_html_e( 'Non', 'duonid-site' ); ?></button>
					</div>
				</div>
				<div class="duonid-demo__reponse" data-etape="reponse" hidden role="status">
					<p class="duonid-demo__titre"><?php esc_html_e( 'C’est noté.', 'duonid-site' ); ?></p>
					<p data-texte-oui hidden><?php echo esc_html( sprintf( __( '%s est au courant. Le planning est à jour.', 'duonid-site' ), $autre ) ); ?></p>
					<p data-texte-non hidden><?php echo esc_html( sprintf( __( '%s est au courant. Rien ne change dans le planning.', 'duonid-site' ), $autre ) ); ?></p>
					<button type="button" class="duonid-demo__rejouer" data-reponse="rejouer"><?php esc_html_e( 'Revoir l’exemple', 'duonid-site' ); ?></button>
				</div>
				<p class="duonid-demo__sans"><?php esc_html_e( 'Sans compte, sans appli.', 'duonid-site' ); ?></p>
			</div>
		<?php endif; ?>
		</div>
		<figcaption><?php echo 'ce-soir' === $ecran ? esc_html__( 'Écran « Ce soir » de l’application. Exemple.', 'duonid-site' ) : esc_html__( 'Essaie : c’est ce que voit l’autre parent. Exemple.', 'duonid-site' ); ?></figcaption>
	</figure>
	<?php
	return ob_get_clean();
}

/* Emplacements vidéo : style « vertical » (pub 9:16), et un emplacement vide n'affiche rien. */
add_action( 'init', function () {
	register_block_style(
		'core/video',
		array(
			'name'  => 'vertical',
			'label' => __( 'Verticale (9:16)', 'duonid-site' ),
		)
	);
} );

add_filter( 'render_block_core/video', function ( $html ) {
	return str_contains( $html, '<video' ) || str_contains( $html, '<iframe' ) ? $html : '';
} );

/* Une section vidéo dont l'emplacement est encore vide n'est pas affichée. */
add_filter( 'render_block_core/group', function ( $html, $bloc ) {
	if ( str_contains( (string) ( $bloc['attrs']['className'] ?? '' ), 'duonid-section--video' ) && ! str_contains( $html, '<video' ) && ! str_contains( $html, '<iframe' ) ) {
		return '';
	}
	return $html;
}, 10, 2 );
