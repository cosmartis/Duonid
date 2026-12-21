<?php
/**
 * Langues sans extension lourde.
 *
 * - Pages : une page racine par langue (slug « fr », « en »…), les autres pages sont ses enfants.
 *   Les adresses deviennent /fr/, /fr/prix/, /en/pricing/…
 * - Articles : une taxonomie « Langue » ; adresse /fr/blog/mon-article/.
 * - Traductions reliées par une « clé de traduction » commune (ex. « prix »).
 * - Balises hreflang, langue du document et locale WordPress suivent la langue de l'adresse.
 * - Une langue non publiée reste invisible pour les visiteurs.
 */

defined( 'ABSPATH' ) || exit;

/**
 * Langues configurées, indexées par code.
 *
 * @param bool $publiees Ne garder que les langues relues et publiées.
 */
function duonid_langues( $publiees = false ) {
	$liste = array();
	foreach ( (array) duonid_reglage( 'langues' ) as $l ) {
		if ( $publiees && empty( $l['publiee'] ) ) {
			continue;
		}
		$liste[ $l['code'] ] = $l;
	}
	return $liste;
}

function duonid_langue_defaut() {
	$code    = duonid_reglage( 'langue_defaut' );
	$langues = duonid_langues();
	return isset( $langues[ $code ] ) ? $code : (string) array_key_first( $langues );
}

/**
 * Premier segment de l'adresse demandée, relatif au dossier de WordPress.
 */
function duonid_segment_adresse() {
	$chemin = wp_parse_url( $_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH ) ?: '/'; // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
	$base   = wp_parse_url( home_url( '/' ), PHP_URL_PATH ) ?: '/';
	if ( 0 === strpos( $chemin, $base ) ) {
		$chemin = substr( $chemin, strlen( $base ) );
	}
	$parts = explode( '/', trim( $chemin, '/' ) );
	return strtolower( $parts[0] ?? '' );
}

/**
 * Langue de la page affichée. Se fonde sur l'adresse, puis sur le contenu.
 */
function duonid_langue_courante() {
	static $memo = null;
	if ( null !== $memo && did_action( 'wp' ) ) {
		return $memo;
	}
	$langues = duonid_langues();
	$code    = null;

	if ( did_action( 'wp' ) && ( is_singular() ) ) {
		$code = duonid_langue_de( get_queried_object_id() );
	}
	if ( ! $code ) {
		$seg  = duonid_segment_adresse();
		$code = isset( $langues[ $seg ] ) ? $seg : null;
	}
	if ( ! $code && isset( $_GET['lang'] ) ) { // phpcs:ignore WordPress.Security.NonceVerification
		$demande = sanitize_key( $_GET['lang'] ); // phpcs:ignore WordPress.Security.NonceVerification
		$code    = isset( $langues[ $demande ] ) ? $demande : null;
	}
	$code = $code ? $code : duonid_langue_defaut();
	if ( did_action( 'wp' ) ) {
		$memo = $code;
	}
	return $code;
}

function duonid_locale_courante() {
	$langues = duonid_langues();
	$code    = duonid_langue_courante();
	return $langues[ $code ]['locale'] ?? get_option( 'WPLANG' ) ?: 'fr_FR';
}

/**
 * Langue d'un contenu : page → racine ; article → taxonomie.
 */
function duonid_langue_de( $post ) {
	$post = get_post( $post );
	if ( ! $post ) {
		return null;
	}
	$langues = duonid_langues();
	if ( 'page' === $post->post_type ) {
		$ancetres = get_post_ancestors( $post );
		$racine   = $ancetres ? get_post( end( $ancetres ) ) : $post;
		if ( $racine && isset( $langues[ $racine->post_name ] ) ) {
			return $racine->post_name;
		}
		return duonid_langue_defaut();
	}
	if ( 'post' === $post->post_type ) {
		$termes = get_the_terms( $post, 'duonid_langue' );
		if ( $termes && ! is_wp_error( $termes ) && isset( $langues[ $termes[0]->slug ] ) ) {
			return $termes[0]->slug;
		}
		return duonid_langue_defaut();
	}
	return null;
}

/**
 * Page racine d'une langue (ex. la page « fr »).
 */
function duonid_racine_langue( $code, $statut = array( 'publish' ) ) {
	$q = get_posts(
		array(
			'post_type'      => 'page',
			'name'           => $code,
			'post_parent'    => 0,
			'post_status'    => $statut,
			'posts_per_page' => 1,
			'fields'         => 'ids',
		)
	);
	return $q ? (int) $q[0] : 0;
}

function duonid_url_langue( $code = null ) {
	$code   = $code ? $code : duonid_langue_courante();
	$racine = duonid_racine_langue( $code );
	return $racine ? get_permalink( $racine ) : home_url( '/' . $code . '/' );
}

/**
 * Traductions publiées d'un contenu, dans les langues publiées : [ code => ID ].
 */
function duonid_traductions( $post ) {
	$post = get_post( $post );
	if ( ! $post ) {
		return array();
	}
	$publiees = duonid_langues( true );
	$sortie   = array();
	$cle      = get_post_meta( $post->ID, '_duonid_cle', true );

	if ( $cle ) {
		$ids = get_posts(
			array(
				'post_type'      => $post->post_type,
				'post_status'    => 'publish',
				'posts_per_page' => 50,
				'fields'         => 'ids',
				'meta_key'       => '_duonid_cle', // phpcs:ignore WordPress.DB.SlowDBQuery
				'meta_value'     => $cle, // phpcs:ignore WordPress.DB.SlowDBQuery
			)
		);
		foreach ( $ids as $id ) {
			$l = duonid_langue_de( $id );
			if ( $l && isset( $publiees[ $l ] ) && ! isset( $sortie[ $l ] ) ) {
				$sortie[ $l ] = (int) $id;
			}
		}
	}
	$propre = duonid_langue_de( $post );
	if ( 'publish' === $post->post_status && isset( $publiees[ $propre ] ) ) {
		$sortie[ $propre ] = (int) $post->ID;
	}
	return $sortie;
}

/* --------------------------------------------------------------------------
 * Locale : les textes du thème et de l'extension suivent la langue de l'adresse.
 * ----------------------------------------------------------------------- */

add_filter( 'locale', function ( $locale ) {
	if ( is_admin() || wp_doing_ajax() || ( defined( 'REST_REQUEST' ) && REST_REQUEST ) || wp_is_json_request() ) {
		return $locale;
	}
	$langues = duonid_langues();
	$seg     = duonid_segment_adresse();
	if ( isset( $langues[ $seg ]['locale'] ) ) {
		return $langues[ $seg ]['locale'];
	}
	return $locale;
} );

/* --------------------------------------------------------------------------
 * Taxonomie « Langue » pour les articles du blog.
 * ----------------------------------------------------------------------- */

function duonid_enregistrer_taxonomie_langue() {
	register_taxonomy(
		'duonid_langue',
		array( 'post' ),
		array(
			'labels'            => array(
				'name'          => __( 'Langues', 'duonid-site' ),
				'singular_name' => __( 'Langue', 'duonid-site' ),
			),
			'public'            => false,
			'show_ui'           => true,
			'show_in_rest'      => true,
			'show_admin_column' => true,
			'hierarchical'      => true,
			'rewrite'           => false,
			'query_var'         => false,
		)
	);
}
add_action( 'init', 'duonid_enregistrer_taxonomie_langue', 5 );

/**
 * Garde les termes de langue alignés sur les réglages.
 */
add_action( 'init', function () {
	if ( ! is_admin() ) {
		return;
	}
	foreach ( duonid_langues() as $code => $l ) {
		if ( ! term_exists( $code, 'duonid_langue' ) ) {
			wp_insert_term( $l['nom'], 'duonid_langue', array( 'slug' => $code ) );
		}
	}
}, 20 );

/**
 * Un article sans langue reçoit la langue par défaut.
 */
add_action( 'save_post_post', function ( $post_id, $post ) {
	if ( wp_is_post_revision( $post_id ) || 'auto-draft' === $post->post_status ) {
		return;
	}
	$termes = wp_get_object_terms( $post_id, 'duonid_langue', array( 'fields' => 'ids' ) );
	if ( empty( $termes ) && ! is_wp_error( $termes ) ) {
		wp_set_object_terms( $post_id, duonid_langue_defaut(), 'duonid_langue' );
	}
}, 10, 2 );

/* --------------------------------------------------------------------------
 * Adresses des articles : /fr/blog/mon-article/
 * ----------------------------------------------------------------------- */

function duonid_regles_adresses() {
	add_rewrite_rule( '^([a-z]{2}(?:-[a-z]{2,4})?)/blog/([^/]+)/?$', 'index.php?name=$matches[2]&duonid_lang=$matches[1]', 'top' );
}
add_action( 'init', 'duonid_regles_adresses' );

add_filter( 'query_vars', function ( $vars ) {
	$vars[] = 'duonid_lang';
	return $vars;
} );

add_filter( 'post_link', function ( $lien, $post ) {
	if ( 'post' !== $post->post_type || ! get_option( 'permalink_structure' ) || ! in_array( $post->post_status, array( 'publish', 'future', 'private' ), true ) ) {
		return $lien;
	}
	$langue = duonid_langue_de( $post );
	return home_url( user_trailingslashit( $langue . '/blog/' . $post->post_name ) );
}, 10, 2 );

/* --------------------------------------------------------------------------
 * Redirections : autres domaines, racine du site, langues non publiées.
 * ----------------------------------------------------------------------- */

add_action( 'plugins_loaded', function () {
	$hote = strtolower( sanitize_text_field( wp_unslash( $_SERVER['HTTP_HOST'] ?? '' ) ) );
	$hote = preg_replace( '/:\d+$/', '', $hote );
	if ( ! $hote || is_admin() || ( defined( 'WP_CLI' ) && WP_CLI ) ) {
		return;
	}
	$sans_www  = function ( $h ) {
		return preg_replace( '/^www\./', '', strtolower( (string) $h ) );
	};
	$principal = wp_parse_url( home_url(), PHP_URL_HOST );
	// Le domaine principal, avec ou sans « www », n'est jamais redirigé par l'extension
	// (l'hébergeur s'en charge) : sinon les deux redirections se renvoient la balle.
	if ( $sans_www( $hote ) === $sans_www( $principal ) ) {
		return;
	}
	foreach ( preg_split( '/\R/', (string) duonid_reglage( 'domaines' ) ) as $ligne ) {
		if ( ! str_contains( $ligne, '=' ) ) {
			continue;
		}
		list( $domaine, $langue ) = array_map( 'trim', explode( '=', $ligne, 2 ) );
		$domaine = strtolower( preg_replace( '#^https?://#', '', $domaine ) );
		if ( $domaine && ( $hote === $domaine || 'www.' . $domaine === $hote ) ) {
			$chemin = ltrim( wp_parse_url( $_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH ) ?: '', '/' ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
			$langue = sanitize_key( $langue );
			if ( $langue && 0 !== strpos( $chemin, $langue . '/' ) ) {
				$chemin = $langue . '/' . $chemin;
			}
			wp_redirect( home_url( '/' . $chemin ), 301, 'DuoNid' ); // phpcs:ignore WordPress.Security.SafeRedirect
			exit;
		}
	}
}, 1 );

add_action( 'template_redirect', function () {
	// Racine du site → langue par défaut. Temporaire (302) : le choix pourra évoluer.
	if ( '' === duonid_segment_adresse() && empty( $_GET ) && ( is_home() || is_front_page() ) ) { // phpcs:ignore WordPress.Security.NonceVerification
		$racine = duonid_racine_langue( duonid_langue_defaut() );
		$cible  = $racine ? get_permalink( $racine ) : '';
		// Jamais de redirection vers la même adresse : si l'accueil de la langue est aussi la
		// « page d'accueil » de WordPress (Réglages › Lecture), elle s'affiche déjà sur « / ».
		if ( $cible && untrailingslashit( (string) wp_parse_url( $cible, PHP_URL_PATH ) ) !== untrailingslashit( (string) wp_parse_url( home_url( '/' ), PHP_URL_PATH ) ) ) {
			wp_safe_redirect( $cible, 302, 'DuoNid' );
			exit;
		}
	}

	// Langue pas encore relue : invisible pour les visiteurs.
	if ( is_singular( array( 'page', 'post' ) ) && ! current_user_can( 'edit_pages' ) ) {
		$publiees = duonid_langues( true );
		if ( ! isset( $publiees[ duonid_langue_de( get_queried_object_id() ) ] ) ) {
			global $wp_query;
			$wp_query->set_404();
			status_header( 404 );
			nocache_headers();
		}
	}

	// Article demandé sous la mauvaise langue → bonne adresse.
	$demande = get_query_var( 'duonid_lang' );
	if ( is_singular( 'post' ) && get_option( 'permalink_structure' ) && ! is_preview() && duonid_langue_de( get_queried_object_id() ) !== $demande ) {
		wp_safe_redirect( get_permalink( get_queried_object_id() ), 301, 'DuoNid' );
		exit;
	}
}, 5 );

/* --------------------------------------------------------------------------
 * hreflang
 * ----------------------------------------------------------------------- */

add_action( 'wp_head', function () {
	if ( ! is_singular() ) {
		return;
	}
	$trad = duonid_traductions( get_queried_object_id() );
	if ( count( $trad ) < 1 ) {
		return;
	}
	foreach ( $trad as $code => $id ) {
		printf( '<link rel="alternate" hreflang="%s" href="%s">' . "\n", esc_attr( $code ), esc_url( get_permalink( $id ) ) );
	}
	$defaut = duonid_langue_defaut();
	if ( isset( $trad[ $defaut ] ) ) {
		printf( '<link rel="alternate" hreflang="x-default" href="%s">' . "\n", esc_url( get_permalink( $trad[ $defaut ] ) ) );
	}
}, 2 );

/* --------------------------------------------------------------------------
 * Boucles de requête : un blog par langue, sans réglage.
 * ----------------------------------------------------------------------- */

add_filter( 'query_loop_block_query_vars', function ( $vars ) {
	$types = (array) ( $vars['post_type'] ?? 'post' );
	if ( in_array( 'post', $types, true ) && empty( $vars['tax_query'] ) ) {
		$vars['tax_query'] = array( // phpcs:ignore WordPress.DB.SlowDBQuery
			array(
				'taxonomy' => 'duonid_langue',
				'field'    => 'slug',
				'terms'    => duonid_langue_courante(),
			),
		);
	}
	return $vars;
} );

/* --------------------------------------------------------------------------
 * Encadré « DuoNid » dans l'éditeur : clé de traduction et place dans le menu.
 * ----------------------------------------------------------------------- */

add_action( 'add_meta_boxes', function () {
	foreach ( array( 'page', 'post' ) as $type ) {
		add_meta_box( 'duonid_meta', 'DuoNid', 'duonid_meta_box', $type, 'side', 'default' );
	}
} );

function duonid_meta_box( $post ) {
	wp_nonce_field( 'duonid_meta', 'duonid_meta_nonce' );
	$cle  = get_post_meta( $post->ID, '_duonid_cle', true );
	$zone = get_post_meta( $post->ID, '_duonid_zone', true );
	echo '<p><label for="duonid_cle"><strong>' . esc_html__( 'Clé de traduction', 'duonid-site' ) . '</strong></label><br>';
	echo '<input type="text" id="duonid_cle" name="duonid_cle" value="' . esc_attr( $cle ) . '" style="width:100%"></p>';
	echo '<p class="description">' . esc_html__( 'Même clé sur les versions d’une même page dans chaque langue (ex. « prix »).', 'duonid-site' ) . '</p>';
	if ( 'page' === $post->post_type ) {
		$zones = array(
			''          => __( 'Menu principal', 'duonid-site' ),
			'legal'     => __( 'Pied de page (pages légales)', 'duonid-site' ),
			'aucune'    => __( 'Aucun menu', 'duonid-site' ),
		);
		echo '<p><label for="duonid_zone"><strong>' . esc_html__( 'Place dans les menus', 'duonid-site' ) . '</strong></label><br><select id="duonid_zone" name="duonid_zone" style="width:100%">';
		foreach ( $zones as $v => $label ) {
			echo '<option value="' . esc_attr( $v ) . '"' . selected( $zone, $v, false ) . '>' . esc_html( $label ) . '</option>';
		}
		echo '</select></p>';
		$ni = get_post_meta( $post->ID, '_duonid_noindex', true );
		echo '<p><label><input type="checkbox" name="duonid_noindex" value="1"' . checked( $ni, '1', false ) . '> ' . esc_html__( 'Ne pas indexer (page de pub)', 'duonid-site' ) . '</label></p>';
	}
}

add_action( 'save_post', function ( $post_id ) {
	if ( ! isset( $_POST['duonid_meta_nonce'] ) || ! wp_verify_nonce( sanitize_text_field( wp_unslash( $_POST['duonid_meta_nonce'] ) ), 'duonid_meta' ) ) {
		return;
	}
	if ( ! current_user_can( 'edit_post', $post_id ) ) {
		return;
	}
	$cle = sanitize_key( wp_unslash( $_POST['duonid_cle'] ?? '' ) );
	$cle ? update_post_meta( $post_id, '_duonid_cle', $cle ) : delete_post_meta( $post_id, '_duonid_cle' );
	if ( isset( $_POST['duonid_zone'] ) ) {
		$zone = sanitize_key( wp_unslash( $_POST['duonid_zone'] ) );
		$zone ? update_post_meta( $post_id, '_duonid_zone', $zone ) : delete_post_meta( $post_id, '_duonid_zone' );
		empty( $_POST['duonid_noindex'] ) ? delete_post_meta( $post_id, '_duonid_noindex' ) : update_post_meta( $post_id, '_duonid_noindex', '1' );
	}
} );
