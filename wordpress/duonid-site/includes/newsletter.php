<?php
/**
 * Newsletter : inscription depuis le site, envoyée directement dans une liste Brevo.
 *
 * - Bloc « Newsletter DuoNid » (pied de page du thème) : e-mail, prénom facultatif,
 *   case de consentement obligatoire et décochée par défaut.
 * - Case facultative « recevoir aussi la newsletter » dans la liste d'attente.
 * - Rien n'est gardé dans WordPress : le contact part chez Brevo (API Contacts).
 * - Clé API : constante DUONID_BREVO_API_KEY dans wp-config.php, ou champ des réglages.
 *   Elle n'est jamais réaffichée ni écrite dans un journal.
 */

defined( 'ABSPATH' ) || exit;

/**
 * Clé API Brevo : la constante de wp-config.php passe avant le réglage.
 */
function duonid_brevo_cle() {
	if ( defined( 'DUONID_BREVO_API_KEY' ) && DUONID_BREVO_API_KEY ) {
		return (string) DUONID_BREVO_API_KEY;
	}
	return (string) get_option( 'duonid_brevo_cle', '' );
}

/**
 * La newsletter est prête quand la clé et le numéro de liste sont réglés.
 */
function duonid_newsletter_prete() {
	return '' !== duonid_brevo_cle() && (int) duonid_reglage( 'brevo_liste' ) > 0;
}

/**
 * Ajoute un contact à la liste newsletter.
 *
 * @return bool Vrai si Brevo a accepté.
 */
function duonid_newsletter_inscrire( $email, $prenom = '' ) {
	if ( ! duonid_newsletter_prete() ) {
		return false;
	}
	return duonid_brevo_ajouter( $email, $prenom, (int) duonid_reglage( 'brevo_liste' ) );
}

/**
 * Ajoute un contact à une liste Brevo (créé, ou mis à jour s'il existe déjà).
 *
 * @return bool Vrai si Brevo a accepté.
 */
function duonid_brevo_ajouter( $email, $prenom, $liste ) {
	if ( '' === duonid_brevo_cle() || $liste < 1 ) {
		return false;
	}
	$corps = array(
		'email'         => strtolower( $email ),
		'listIds'       => array( (int) $liste ),
		'updateEnabled' => true,
	);
	if ( $prenom ) {
		$corps['attributes'] = array( 'PRENOM' => $prenom );
	}
	$rep = wp_remote_post(
		'https://api.brevo.com/v3/contacts',
		array(
			'timeout' => 15,
			'headers' => array(
				'api-key'      => duonid_brevo_cle(),
				'content-type' => 'application/json',
				'accept'       => 'application/json',
			),
			'body'    => wp_json_encode( $corps ),
		)
	);
	$code = is_wp_error( $rep ) ? 0 : (int) wp_remote_retrieve_response_code( $rep );
	// 201 : créé ; 204 : contact existant mis à jour.
	return 201 === $code || 204 === $code;
}

/* --------------------------------------------------------------------------
 * Bloc d'inscription
 * ----------------------------------------------------------------------- */

add_action( 'init', function () {
	wp_register_script( 'duonid-newsletter', DUONID_SITE_URL . 'assets/newsletter.js', array(), DUONID_SITE_VERSION, array( 'in_footer' => true, 'strategy' => 'defer' ) );
	register_block_type(
		'duonid/newsletter',
		array(
			'api_version'     => 3,
			'category'        => 'widgets',
			'editor_script'   => 'duonid-blocs-editeur',
			'style'           => 'duonid-blocs',
			'title'           => __( 'Newsletter DuoNid', 'duonid-site' ),
			'supports'        => array( 'html' => false ),
			'view_script'     => 'duonid-newsletter',
			'render_callback' => 'duonid_bloc_newsletter',
		)
	);
} );

/**
 * Formulaire d'inscription. Rien n'est affiché tant que Brevo n'est pas réglé.
 */
function duonid_bloc_newsletter() {
	if ( ! duonid_newsletter_prete() ) {
		return '';
	}
	static $n = 0;
	++$n;
	$id   = 'duonid-nl-' . $n;
	$etat = isset( $_GET['newsletter'] ) ? sanitize_key( $_GET['newsletter'] ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	ob_start();
	?>
	<div class="duonid-nl" id="newsletter">
		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" class="duonid-nl__form">
			<p class="duonid-nl__titre"><?php esc_html_e( 'La newsletter', 'duonid-site' ); ?></p>
			<p class="duonid-nl__intro duonid-nl__champ"><?php esc_html_e( 'Les nouveautés de DuoNid et des conseils simples pour la garde alternée. Quelques e-mails par mois, au plus.', 'duonid-site' ); ?></p>
			<input type="hidden" name="action" value="duonid_newsletter">
			<input type="hidden" name="t" value="<?php echo esc_attr( time() ); ?>">
			<input type="hidden" name="retour" value="<?php echo esc_attr( is_singular() ? get_permalink() : duonid_url_langue() ); ?>">
			<p class="duonid-contact__piege" aria-hidden="true"><label>Site web <input type="text" name="site" tabindex="-1" autocomplete="off"></label></p>
			<div class="duonid-nl__ligne duonid-nl__champ">
				<p><label for="<?php echo esc_attr( $id ); ?>-email"><?php esc_html_e( 'E-mail', 'duonid-site' ); ?></label>
					<input id="<?php echo esc_attr( $id ); ?>-email" type="email" name="email" maxlength="190" autocomplete="email" required></p>
				<p><label for="<?php echo esc_attr( $id ); ?>-prenom"><?php esc_html_e( 'Prénom (facultatif)', 'duonid-site' ); ?></label>
					<input id="<?php echo esc_attr( $id ); ?>-prenom" type="text" name="prenom" maxlength="80" autocomplete="given-name"></p>
			</div>
			<p class="duonid-nl__case duonid-nl__champ"><label><input type="checkbox" name="consentement" value="1" required>
				<span><?php esc_html_e( 'J’accepte de recevoir la newsletter de DuoNid par e-mail. Je peux me désinscrire à tout moment, depuis chaque e-mail.', 'duonid-site' ); ?></span></label></p>
			<div class="wp-block-button duonid-nl__champ"><button type="submit" class="wp-block-button__link wp-element-button"><?php esc_html_e( 'M’inscrire', 'duonid-site' ); ?></button></div>
			<p class="duonid-nl__info duonid-nl__champ"><?php esc_html_e( 'Ton e-mail et ton prénom sont transmis à notre outil d’envoi (Brevo, en France), seulement pour la newsletter.', 'duonid-site' ); ?></p>
			<p class="duonid-nl__ok" role="status" <?php echo 'ok' === $etat ? '' : 'hidden'; ?>><?php esc_html_e( 'C’est noté, merci. Un e-mail de bienvenue arrive.', 'duonid-site' ); ?></p>
			<p class="duonid-nl__erreur" role="alert" <?php echo 'erreur' === $etat ? '' : 'hidden'; ?>><?php esc_html_e( 'L’inscription n’a pas marché. Vérifie ton e-mail, coche la case et réessaie.', 'duonid-site' ); ?></p>
		</form>
	</div>
	<?php
	return ob_get_clean();
}

/* --------------------------------------------------------------------------
 * Enregistrement
 * ----------------------------------------------------------------------- */

/**
 * Limite d'envois par adresse IP (empreinte, jamais l'adresse elle-même).
 */
function duonid_newsletter_limite() {
	$ip  = sanitize_text_field( $_SERVER['REMOTE_ADDR'] ?? '' ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
	$cle = 'duonid_nl_' . substr( hash_hmac( 'sha256', $ip, wp_salt( 'nonce' ) ), 0, 20 );
	$nb  = (int) get_transient( $cle );
	if ( $nb >= 10 ) {
		return false;
	}
	set_transient( $cle, $nb + 1, HOUR_IN_SECONDS );
	return true;
}

function duonid_newsletter_traiter() {
	$in     = wp_unslash( $_POST ); // phpcs:ignore WordPress.Security.NonceVerification
	$ajax   = isset( $_SERVER['HTTP_X_DUONID'] );
	$retour = wp_validate_redirect( esc_url_raw( $in['retour'] ?? '' ), home_url( '/' ) );
	$fin    = function ( $ok ) use ( $ajax, $retour ) {
		if ( $ajax ) {
			wp_send_json( array( 'ok' => $ok ), $ok ? 200 : 400 );
		}
		wp_safe_redirect( add_query_arg( 'newsletter', $ok ? 'ok' : 'erreur', $retour ) . '#newsletter' );
		exit;
	};

	// Robots : champ piège rempli ou envoi en moins de 2 secondes → réponse normale, rien d'envoyé.
	if ( ! empty( $in['site'] ) || time() - (int) ( $in['t'] ?? 0 ) < 2 ) {
		$fin( true );
	}
	// Consentement explicite obligatoire.
	if ( empty( $in['consentement'] ) || ! duonid_newsletter_limite() ) {
		$fin( false );
	}
	$email = strtolower( sanitize_email( $in['email'] ?? '' ) );
	if ( ! is_email( $email ) ) {
		$fin( false );
	}
	$fin( duonid_newsletter_inscrire( $email, sanitize_text_field( $in['prenom'] ?? '' ) ) );
}
add_action( 'admin_post_nopriv_duonid_newsletter', 'duonid_newsletter_traiter' );
add_action( 'admin_post_duonid_newsletter', 'duonid_newsletter_traiter' );

/* --------------------------------------------------------------------------
 * Administration : rappel tant que Brevo n'est pas réglé
 * ----------------------------------------------------------------------- */

add_action( 'admin_notices', function () {
	if ( ! current_user_can( 'manage_options' ) || duonid_newsletter_prete() ) {
		return;
	}
	$ecran = get_current_screen();
	if ( ! $ecran || 'settings_page_duonid' !== $ecran->id ) {
		return;
	}
	echo '<div class="notice notice-info"><p>' . esc_html__( 'Newsletter : le formulaire d’inscription s’affiche dès que la clé API Brevo et le numéro de la liste sont remplis, plus bas.', 'duonid-site' ) . '</p></div>';
} );
