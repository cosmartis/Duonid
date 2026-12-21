<?php
/**
 * Liste d'attente, tant que l'application n'est pas en ligne.
 *
 * « Essayer gratuitement » ouvre un petit formulaire (e-mail, prénom facultatif).
 * « Se connecter » explique que la connexion arrive bientôt et propose le même formulaire.
 * Les inscrits sont visibles dans l'administration (Liste d'attente), exportables en CSV,
 * et chaque inscription envoie un e-mail à l'adresse de contact.
 * Dès que l'adresse de l'application est réglée, tout cela disparaît du site.
 */

defined( 'ABSPATH' ) || exit;

add_action( 'init', function () {
	register_post_type(
		'duonid_attente',
		array(
			'labels'          => array(
				'name'          => __( 'Liste d’attente', 'duonid-site' ),
				'singular_name' => __( 'Inscrit', 'duonid-site' ),
				'menu_name'     => __( 'Liste d’attente', 'duonid-site' ),
				'all_items'     => __( 'Inscrits', 'duonid-site' ),
				'search_items'  => __( 'Chercher un e-mail', 'duonid-site' ),
				'not_found'     => __( 'Personne pour l’instant.', 'duonid-site' ),
			),
			'public'          => false,
			'show_ui'         => true,
			'show_in_menu'    => true,
			'menu_icon'       => 'dashicons-email-alt',
			'menu_position'   => 26,
			'supports'        => array( 'title' ),
			'capability_type' => 'post',
			'capabilities'    => array( 'create_posts' => 'do_not_allow' ),
			'map_meta_cap'    => true,
			'show_in_rest'    => false,
			'rewrite'         => false,
			'query_var'       => false,
		)
	);
} );

/* --------------------------------------------------------------------------
 * Site : fenêtre d'inscription
 * ----------------------------------------------------------------------- */

add_action( 'wp_enqueue_scripts', function () {
	if ( duonid_app_configuree() ) {
		return;
	}
	wp_enqueue_script( 'duonid-attente', DUONID_SITE_URL . 'assets/attente.js', array(), DUONID_SITE_VERSION, array( 'in_footer' => true, 'strategy' => 'defer' ) );
	wp_enqueue_style( 'duonid-blocs' );
} );

add_action( 'wp_footer', function () {
	if ( duonid_app_configuree() ) {
		return;
	}
	$jours = (int) duonid_reglage( 'essai_jours' );
	?>
	<dialog id="duonid-attente" class="duonid-attente" aria-labelledby="duonid-attente-titre">
		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" class="duonid-attente__form">
			<button type="button" class="duonid-attente__fermer" data-fermer aria-label="<?php esc_attr_e( 'Fermer', 'duonid-site' ); ?>">×</button>
			<p id="duonid-attente-titre" class="duonid-attente__titre" data-titre-essai><?php esc_html_e( 'DuoNid arrive très bientôt', 'duonid-site' ); ?></p>
			<p id="duonid-attente-titre-c" class="duonid-attente__titre" data-titre-connexion hidden><?php esc_html_e( 'La connexion arrive bientôt', 'duonid-site' ); ?></p>
			<p data-texte-essai><?php
				echo esc_html(
					$jours > 0
						/* translators: %d: nombre de jours d'essai */
						? sprintf( __( 'Laisse ton e-mail : tu seras parmi les premiers prévenus, avec ton essai gratuit de %d jours.', 'duonid-site' ), $jours )
						: __( 'Laisse ton e-mail : tu seras parmi les premiers prévenus.', 'duonid-site' )
				);
			?></p>
			<p data-texte-connexion hidden><?php esc_html_e( 'L’application ouvre bientôt. Laisse ton e-mail pour être prévenu dès que tu peux créer ton compte.', 'duonid-site' ); ?></p>
			<input type="hidden" name="action" value="duonid_attente">
			<input type="hidden" name="t" value="<?php echo esc_attr( time() ); ?>">
			<input type="hidden" name="langue" value="<?php echo esc_attr( duonid_langue_courante() ); ?>">
			<input type="hidden" name="origine" value="essai">
			<input type="hidden" name="retour" value="<?php echo esc_attr( is_singular() ? get_permalink() : duonid_url_langue() ); ?>">
			<p class="duonid-contact__piege" aria-hidden="true"><label>Site web <input type="text" name="site" tabindex="-1" autocomplete="off"></label></p>
			<p class="duonid-attente__champ"><label for="duonid-attente-email"><?php esc_html_e( 'E-mail', 'duonid-site' ); ?></label>
				<input id="duonid-attente-email" type="email" name="email" maxlength="190" autocomplete="email" required></p>
			<p class="duonid-attente__champ"><label for="duonid-attente-prenom"><?php esc_html_e( 'Prénom (facultatif)', 'duonid-site' ); ?></label>
				<input id="duonid-attente-prenom" type="text" name="prenom" maxlength="80" autocomplete="given-name"></p>
			<?php if ( duonid_newsletter_prete() ) : ?>
			<p class="duonid-attente__case duonid-attente__champ"><label><input type="checkbox" name="newsletter" value="1">
				<span><?php esc_html_e( 'Je veux aussi recevoir la newsletter (facultatif, désinscription à tout moment).', 'duonid-site' ); ?></span></label></p>
			<?php endif; ?>
			<div class="wp-block-button duonid-attente__champ"><button type="submit" class="wp-block-button__link wp-element-button"><?php esc_html_e( 'Me prévenir', 'duonid-site' ); ?></button></div>
			<p class="duonid-attente__info duonid-attente__champ"><?php esc_html_e( 'Ton e-mail sert uniquement à te prévenir du lancement. Un seul message, puis il est effacé. Tu peux demander son effacement à tout moment.', 'duonid-site' ); ?></p>
			<p class="duonid-attente__ok" role="status" hidden><?php esc_html_e( 'C’est noté. On te prévient dès l’ouverture.', 'duonid-site' ); ?></p>
			<p class="duonid-attente__erreur" role="alert" hidden><?php esc_html_e( 'L’inscription n’a pas marché. Vérifie ton e-mail et réessaie.', 'duonid-site' ); ?></p>
		</form>
	</dialog>
	<?php
}, 40 );

/* --------------------------------------------------------------------------
 * Enregistrement
 * ----------------------------------------------------------------------- */

function duonid_attente_traiter() {
	$in    = wp_unslash( $_POST ); // phpcs:ignore WordPress.Security.NonceVerification
	$ajax  = isset( $_SERVER['HTTP_X_DUONID'] );
	$retour = wp_validate_redirect( esc_url_raw( $in['retour'] ?? '' ), home_url( '/' ) );
	$fin   = function ( $ok ) use ( $ajax, $retour ) {
		if ( $ajax ) {
			wp_send_json( array( 'ok' => $ok ), $ok ? 200 : 400 );
		}
		wp_safe_redirect( add_query_arg( 'attente', $ok ? 'ok' : 'erreur', $retour ) );
		exit;
	};

	// Robots : champ piège rempli ou envoi en moins de 2 secondes → réponse normale, rien d'enregistré.
	if ( ! empty( $in['site'] ) || time() - (int) ( $in['t'] ?? 0 ) < 2 ) {
		$fin( true );
	}

	$ip  = sanitize_text_field( $_SERVER['REMOTE_ADDR'] ?? '' ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
	$cle = 'duonid_attente_' . substr( hash_hmac( 'sha256', $ip, wp_salt( 'nonce' ) ), 0, 20 );
	$nb  = (int) get_transient( $cle );
	if ( $nb >= 10 ) {
		$fin( false );
	}
	set_transient( $cle, $nb + 1, HOUR_IN_SECONDS );

	$email = strtolower( sanitize_email( $in['email'] ?? '' ) );
	if ( ! is_email( $email ) ) {
		$fin( false );
	}
	$prenom  = sanitize_text_field( $in['prenom'] ?? '' );
	$langue  = sanitize_key( $in['langue'] ?? '' );
	$origine = 'connexion' === ( $in['origine'] ?? '' ) ? 'connexion' : 'essai';

	// Une seule inscription par e-mail.
	$existe = get_posts(
		array(
			'post_type'      => 'duonid_attente',
			'post_status'    => 'any',
			'title'          => $email,
			'fields'         => 'ids',
			'posts_per_page' => 1,
		)
	);
	if ( $existe ) {
		if ( ! empty( $in['newsletter'] ) ) {
			duonid_newsletter_inscrire( $email, $prenom );
		}
		$fin( true );
	}

	$id = wp_insert_post(
		array(
			'post_type'   => 'duonid_attente',
			'post_status' => 'private',
			'post_title'  => $email,
		)
	);
	if ( ! $id || is_wp_error( $id ) ) {
		$fin( false );
	}
	update_post_meta( $id, '_prenom', $prenom );
	update_post_meta( $id, '_langue', $langue );
	update_post_meta( $id, '_origine', $origine );
	if ( ! empty( $in['newsletter'] ) ) {
		duonid_newsletter_inscrire( $email, $prenom );
	}

	$dest = duonid_reglage( 'email_contact' ) ? duonid_reglage( 'email_contact' ) : get_option( 'admin_email' );
	wp_mail(
		$dest,
		sprintf( '[%s] %s', get_bloginfo( 'name' ), __( 'Nouvel inscrit sur la liste d’attente', 'duonid-site' ) ),
		$email . ( $prenom ? ' (' . $prenom . ')' : '' ) . "\n" . __( 'Langue :', 'duonid-site' ) . ' ' . $langue . "\n" . __( 'Bouton :', 'duonid-site' ) . ' ' . $origine . "\n\n" . admin_url( 'edit.php?post_type=duonid_attente' )
	);
	$fin( true );
}
add_action( 'admin_post_nopriv_duonid_attente', 'duonid_attente_traiter' );
add_action( 'admin_post_duonid_attente', 'duonid_attente_traiter' );

/* --------------------------------------------------------------------------
 * Administration : colonnes et export CSV
 * ----------------------------------------------------------------------- */

add_filter( 'manage_duonid_attente_posts_columns', function () {
	return array(
		'cb'      => '<input type="checkbox">',
		'title'   => __( 'E-mail', 'duonid-site' ),
		'prenom'  => __( 'Prénom', 'duonid-site' ),
		'langue'  => __( 'Langue', 'duonid-site' ),
		'origine' => __( 'Bouton', 'duonid-site' ),
		'date'    => __( 'Date', 'duonid-site' ),
	);
} );

add_action( 'manage_duonid_attente_posts_custom_column', function ( $col, $id ) {
	$map = array( 'prenom' => '_prenom', 'langue' => '_langue', 'origine' => '_origine' );
	if ( isset( $map[ $col ] ) ) {
		echo esc_html( get_post_meta( $id, $map[ $col ], true ) );
	}
}, 10, 2 );

add_action( 'manage_posts_extra_tablenav', function ( $ou ) {
	if ( 'top' !== $ou || 'duonid_attente' !== get_current_screen()->post_type ) {
		return;
	}
	$url = wp_nonce_url( admin_url( 'admin-post.php?action=duonid_attente_csv' ), 'duonid_attente_csv' );
	echo '<div class="alignleft actions"><a class="button" href="' . esc_url( $url ) . '">' . esc_html__( 'Exporter en CSV', 'duonid-site' ) . '</a></div>';
} );

add_action( 'admin_post_duonid_attente_csv', function () {
	if ( ! current_user_can( 'edit_others_posts' ) ) {
		wp_die( esc_html__( 'Accès refusé.', 'duonid-site' ) );
	}
	check_admin_referer( 'duonid_attente_csv' );
	nocache_headers();
	header( 'Content-Type: text/csv; charset=utf-8' );
	header( 'Content-Disposition: attachment; filename="liste-attente-' . gmdate( 'Y-m-d' ) . '.csv"' );
	$out = fopen( 'php://output', 'w' );
	fwrite( $out, "\xEF\xBB\xBF" ); // Excel lit les accents.
	fputcsv( $out, array( 'email', 'prenom', 'langue', 'bouton', 'date' ), ';' );
	foreach ( get_posts( array( 'post_type' => 'duonid_attente', 'post_status' => 'any', 'posts_per_page' => -1, 'orderby' => 'date', 'order' => 'ASC' ) ) as $p ) {
		$ligne = array( $p->post_title, get_post_meta( $p->ID, '_prenom', true ), get_post_meta( $p->ID, '_langue', true ), get_post_meta( $p->ID, '_origine', true ), get_the_date( 'Y-m-d H:i', $p ) );
		// Pas de formule exécutable à l'ouverture dans un tableur.
		$ligne = array_map( function ( $v ) {
			return preg_match( '/^[=+\-@]/', (string) $v ) ? "'" . $v : $v;
		}, $ligne );
		fputcsv( $out, $ligne, ';' );
	}
	fclose( $out ); // phpcs:ignore WordPress.WP.AlternativeFunctions
	exit;
} );
