<?php
/**
 * Installation en un clic : pages de la langue choisie, icône du site (favicon),
 * adresses lisibles. Une page existante n'est jamais écrasée.
 */

defined( 'ABSPATH' ) || exit;

add_action( 'admin_post_duonid_installer', function () {
	if ( ! current_user_can( 'manage_options' ) ) {
		wp_die( esc_html__( 'Accès refusé.', 'duonid-site' ) );
	}
	check_admin_referer( 'duonid_installer' );
	$langue = sanitize_key( wp_unslash( $_POST['langue'] ?? '' ) );
	duonid_installer( $langue );
	wp_safe_redirect( admin_url( 'options-general.php?page=duonid&duonid=installe' ) );
	exit;
} );

/**
 * @param string $langue Code de langue configuré.
 * @return int[] Pages créées ou trouvées, par clé.
 */
function duonid_installer( $langue ) {
	$langues = duonid_langues();
	if ( ! isset( $langues[ $langue ] ) ) {
		$langue = duonid_langue_defaut();
	}

	// Adresses lisibles (/fr/prix/) : nécessaires aux langues.
	if ( ! get_option( 'permalink_structure' ) ) {
		update_option( 'permalink_structure', '/%postname%/' );
	}

	// La racine « / » redirige vers la langue : l'accueil de WordPress reste « derniers articles ».
	if ( 'page' === get_option( 'show_on_front' ) ) {
		update_option( 'show_on_front', 'posts' );
	}

	// Brouillons pour une langue pas encore relue, publiées sinon.
	$statut = empty( $langues[ $langue ]['publiee'] ) ? 'draft' : 'publish';
	$ids    = array();
	$racine = 0;

	foreach ( duonid_pages_par_defaut( $langue ) as $page ) {
		$parent = 'accueil' === $page['cle'] ? 0 : $racine;
		$existe = get_posts(
			array(
				'post_type'      => 'page',
				'post_status'    => 'any',
				'name'           => $page['slug'],
				'post_parent'    => $parent,
				'posts_per_page' => 1,
				'fields'         => 'ids',
			)
		);
		if ( $existe ) {
			$id = (int) $existe[0];
		} else {
			$id = wp_insert_post(
				wp_slash(
					array(
						'post_type'    => 'page',
						'post_status'  => $statut,
						'post_title'   => $page['titre'],
						'post_name'    => $page['slug'],
						'post_parent'  => $parent,
						'menu_order'   => $page['ordre'],
						'post_excerpt' => $page['extrait'] ?? '',
						'post_content' => $page['contenu'],
						'comment_status' => 'closed',
						'ping_status'  => 'closed',
					)
				)
			);
			if ( is_wp_error( $id ) || ! $id ) {
				continue;
			}
			update_post_meta( $id, '_duonid_cle', $page['cle'] );
			if ( $page['zone'] ) {
				update_post_meta( $id, '_duonid_zone', $page['zone'] );
			}
			if ( ! empty( $page['noindex'] ) ) {
				update_post_meta( $id, '_duonid_noindex', '1' );
			}
			if ( ! empty( $page['modele'] ) ) {
				update_post_meta( $id, '_wp_page_template', $page['modele'] );
			}
		}
		if ( 'accueil' === $page['cle'] ) {
			$racine = $id;
		}
		$ids[ $page['cle'] ] = $id;
	}

	duonid_installer_icone();
	flush_rewrite_rules();
	return $ids;
}

/**
 * Icône du site (favicon, icône d'écran d'accueil) : l'icône « D » de DuoNid.
 * Ne remplace pas une icône déjà choisie.
 */
function duonid_installer_icone() {
	if ( get_option( 'site_icon' ) ) {
		return;
	}
	require_once ABSPATH . 'wp-admin/includes/file.php';
	require_once ABSPATH . 'wp-admin/includes/image.php';
	require_once ABSPATH . 'wp-admin/includes/media.php';

	$source = DUONID_SITE_DIR . 'images/icone-512.png';
	$tmp    = wp_tempnam( 'duonid-icone.png' );
	copy( $source, $tmp );
	$id = media_handle_sideload(
		array(
			'name'     => 'duonid-icone.png',
			'tmp_name' => $tmp,
		),
		0,
		get_bloginfo( 'name' )
	);
	if ( is_wp_error( $id ) ) {
		wp_delete_file( $tmp );
		return;
	}
	update_option( 'site_icon', $id );
}

/**
 * Favicon de secours tant qu'aucune icône du site n'est choisie.
 */
add_action( 'wp_head', function () {
	if ( has_site_icon() ) {
		return;
	}
	$url = esc_url( DUONID_SITE_URL . 'images/icone-512.png' );
	echo '<link rel="icon" href="' . $url . '" sizes="512x512">' . "\n";
	echo '<link rel="apple-touch-icon" href="' . $url . '">' . "\n";
}, 8 );
