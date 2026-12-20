<?php
/**
 * Référencement : description, partage sur les réseaux, données structurées,
 * plan du site (celui de WordPress, /wp-sitemap.xml) et pages non indexées.
 *
 * Se retire de lui-même si Yoast SEO ou Rank Math est actif, pour ne rien dupliquer.
 */

defined( 'ABSPATH' ) || exit;

function duonid_seo_externe() {
	return defined( 'WPSEO_VERSION' ) || defined( 'RANK_MATH_VERSION' ) || defined( 'SEOPRESS_VERSION' );
}

add_action( 'init', function () {
	add_post_type_support( 'page', 'excerpt' );
} );

/**
 * Description courte : extrait, sinon début du texte.
 */
function duonid_description( $post = null ) {
	$post = get_post( $post );
	if ( ! $post ) {
		return get_bloginfo( 'description' );
	}
	$texte = has_excerpt( $post ) ? $post->post_excerpt : wp_strip_all_tags( strip_shortcodes( excerpt_remove_blocks( $post->post_content ) ) );
	$texte = trim( preg_replace( '/\s+/', ' ', $texte ) );
	return $texte ? wp_html_excerpt( $texte, 158, '…' ) : get_bloginfo( 'description' );
}

add_action( 'wp_head', function () {
	if ( duonid_seo_externe() ) {
		return;
	}
	$singulier = is_singular();
	$desc      = $singulier ? duonid_description( get_queried_object_id() ) : get_bloginfo( 'description' );
	$url       = $singulier ? get_permalink( get_queried_object_id() ) : home_url( add_query_arg( array() ) );
	$image     = $singulier && has_post_thumbnail( get_queried_object_id() ) ? get_the_post_thumbnail_url( get_queried_object_id(), 'large' ) : get_site_icon_url( 512 );

	if ( $desc ) {
		printf( '<meta name="description" content="%s">' . "\n", esc_attr( $desc ) );
	}
	printf( '<meta property="og:site_name" content="%s">' . "\n", esc_attr( get_bloginfo( 'name' ) ) );
	printf( '<meta property="og:locale" content="%s">' . "\n", esc_attr( duonid_locale_courante() ) );
	printf( '<meta property="og:type" content="%s">' . "\n", is_singular( 'post' ) ? 'article' : 'website' );
	printf( '<meta property="og:title" content="%s">' . "\n", esc_attr( wp_get_document_title() ) );
	if ( $desc ) {
		printf( '<meta property="og:description" content="%s">' . "\n", esc_attr( $desc ) );
	}
	printf( '<meta property="og:url" content="%s">' . "\n", esc_url( $url ) );
	if ( $image ) {
		printf( '<meta property="og:image" content="%s">' . "\n", esc_url( $image ) );
	}
	echo '<meta name="twitter:card" content="summary_large_image">' . "\n";
}, 3 );

/**
 * Pages de pub (page d'arrivée) : pas d'indexation, pour ne pas concurrencer l'accueil.
 */
add_filter( 'wp_robots', function ( $robots ) {
	if ( is_singular() && get_post_meta( get_queried_object_id(), '_duonid_noindex', true ) ) {
		$robots['noindex'] = true;
		$robots['follow']  = true;
	}
	return $robots;
} );

/* --------------------------------------------------------------------------
 * Données structurées (JSON-LD)
 * ----------------------------------------------------------------------- */

/**
 * Pays des prix par défaut pour une langue.
 */
function duonid_pays_de_langue( $code = null ) {
	$langues = duonid_langues();
	$code    = $code ? $code : duonid_langue_courante();
	$voulu   = $langues[ $code ]['pays'] ?? '';
	$pays    = (array) duonid_reglage( 'pays' );
	foreach ( $pays as $p ) {
		if ( $p['code'] === $voulu ) {
			return $p;
		}
	}
	return $pays[0] ?? null;
}

/**
 * Questions et réponses lues dans les blocs « Détails » de la page.
 */
function duonid_questions_de( $contenu ) {
	$sortie = array();
	$pile   = parse_blocks( $contenu );
	while ( $pile ) {
		$b = array_shift( $pile );
		if ( 'core/details' === ( $b['blockName'] ?? '' ) ) {
			$html = render_block( $b );
			if ( preg_match( '#<summary[^>]*>(.*?)</summary>(.*)</details>#s', $html, $m ) ) {
				$q = trim( wp_strip_all_tags( $m[1] ) );
				$r = trim( preg_replace( '/\s+/', ' ', wp_strip_all_tags( $m[2] ) ) );
				if ( $q && $r ) {
					$sortie[] = array(
						'@type'          => 'Question',
						'name'           => $q,
						'acceptedAnswer' => array(
							'@type' => 'Answer',
							'text'  => $r,
						),
					);
				}
			}
		}
		if ( ! empty( $b['innerBlocks'] ) ) {
			array_push( $pile, ...$b['innerBlocks'] );
		}
	}
	return $sortie;
}

add_action( 'wp_head', function () {
	if ( duonid_seo_externe() ) {
		return;
	}
	$nom    = get_bloginfo( 'name' );
	$accueil = duonid_url_langue();
	$graphe = array(
		array(
			'@type' => 'Organization',
			'@id'   => home_url( '/#organisation' ),
			'name'  => $nom,
			'url'   => $accueil,
			'logo'  => get_site_icon_url( 512 ) ? get_site_icon_url( 512 ) : null,
		),
		array(
			'@type'      => 'WebSite',
			'@id'        => home_url( '/#site' ),
			'name'       => $nom,
			'url'        => $accueil,
			'inLanguage' => str_replace( '_', '-', duonid_locale_courante() ),
			'publisher'  => array( '@id' => home_url( '/#organisation' ) ),
		),
	);

	if ( is_singular( 'page' ) ) {
		$id  = get_queried_object_id();
		$cle = get_post_meta( $id, '_duonid_cle', true );

		if ( in_array( $cle, array( 'accueil', 'prix' ), true ) ) {
			$pays = duonid_pays_de_langue();
			$app  = array(
				'@type'               => 'SoftwareApplication',
				'name'                => $nom,
				'applicationCategory' => 'LifestyleApplication',
				'operatingSystem'     => 'Web, iOS, Android',
				'description'         => duonid_description( $id ),
				'url'                 => $accueil,
			);
			if ( $pays && $pays['mensuel'] ) {
				$dec = duonid_decimales( $pays['devise'] );
				$app['offers'] = array(
					array(
						'@type'         => 'Offer',
						'name'          => __( 'Mensuel', 'duonid-site' ),
						'price'         => number_format( $pays['mensuel'] / ( 10 ** $dec ), $dec, '.', '' ),
						'priceCurrency' => $pays['devise'],
						'eligibleRegion' => $pays['code'],
					),
					array(
						'@type'         => 'Offer',
						'name'          => __( 'Annuel', 'duonid-site' ),
						'price'         => number_format( $pays['annuel'] / ( 10 ** $dec ), $dec, '.', '' ),
						'priceCurrency' => $pays['devise'],
						'eligibleRegion' => $pays['code'],
					),
				);
			}
			$graphe[] = $app;
		}

		$questions = duonid_questions_de( get_post_field( 'post_content', $id ) );
		if ( $questions ) {
			$graphe[] = array(
				'@type'      => 'FAQPage',
				'mainEntity' => $questions,
			);
		}
	}

	if ( is_singular( 'post' ) ) {
		$id       = get_queried_object_id();
		$graphe[] = array(
			'@type'         => 'BlogPosting',
			'headline'      => get_the_title( $id ),
			'datePublished' => get_the_date( 'c', $id ),
			'dateModified'  => get_the_modified_date( 'c', $id ),
			'inLanguage'    => str_replace( '_', '-', duonid_locale_courante() ),
			'mainEntityOfPage' => get_permalink( $id ),
			'image'         => has_post_thumbnail( $id ) ? get_the_post_thumbnail_url( $id, 'large' ) : null,
			'author'        => array( '@id' => home_url( '/#organisation' ) ),
			'publisher'     => array( '@id' => home_url( '/#organisation' ) ),
		);
	}

	$graphe = array_map( 'array_filter', $graphe );
	echo '<script type="application/ld+json">' . wp_json_encode(
		array(
			'@context' => 'https://schema.org',
			'@graph'   => $graphe,
		),
		JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE | JSON_HEX_TAG
	) . "</script>\n";
}, 4 );

/* --------------------------------------------------------------------------
 * Plan du site : sans auteurs, sans pages non indexées ni langues non publiées.
 * ----------------------------------------------------------------------- */

add_filter( 'wp_sitemaps_add_provider', function ( $provider, $nom ) {
	return 'users' === $nom ? false : $provider;
}, 10, 2 );

add_filter( 'wp_sitemaps_posts_query_args', function ( $args, $type ) {
	if ( 'page' !== $type ) {
		return $args;
	}
	$exclus = get_posts(
		array(
			'post_type'      => 'page',
			'post_status'    => 'publish',
			'posts_per_page' => 500,
			'fields'         => 'ids',
			'meta_key'       => '_duonid_noindex', // phpcs:ignore WordPress.DB.SlowDBQuery
			'meta_value'     => '1', // phpcs:ignore WordPress.DB.SlowDBQuery
		)
	);
	$publiees = duonid_langues( true );
	foreach ( duonid_langues() as $code => $l ) {
		if ( isset( $publiees[ $code ] ) ) {
			continue;
		}
		$racine = duonid_racine_langue( $code );
		if ( $racine ) {
			$exclus[] = $racine;
			$exclus   = array_merge( $exclus, wp_list_pluck( get_pages( array( 'child_of' => $racine ) ), 'ID' ) );
		}
	}
	$exclus[] = duonid_racine_langue( duonid_langue_defaut() ); // déjà donnée comme accueil.
	$args['post__not_in'] = array_merge( $args['post__not_in'] ?? array(), array_filter( $exclus ) );
	return $args;
}, 10, 2 );

add_filter( 'wp_sitemaps_taxonomies', function ( $tax ) {
	unset( $tax['post_tag'] );
	return $tax;
} );

/**
 * Titre de l'accueil : « DuoNid – L'appli qui simplifie la garde alternée ».
 */
add_filter( 'document_title_parts', function ( $parts ) {
	if ( is_singular( 'page' ) && 'accueil' === get_post_meta( get_queried_object_id(), '_duonid_cle', true ) ) {
		$parts = array(
			'title'   => get_bloginfo( 'name' ),
			'tagline' => __( 'L’appli qui simplifie la garde alternée', 'duonid-site' ),
		);
	}
	return $parts;
} );

// La racine « / » redirige vers la langue par défaut : le plan du site donne directement cette adresse.
add_filter( 'wp_sitemaps_posts_show_on_front_entry', function ( $entree ) {
	$racine = duonid_racine_langue( duonid_langue_defaut() );
	if ( $racine ) {
		$entree['loc']     = get_permalink( $racine );
		$entree['lastmod'] = get_post_modified_time( DATE_W3C, true, $racine );
	}
	return $entree;
} );
