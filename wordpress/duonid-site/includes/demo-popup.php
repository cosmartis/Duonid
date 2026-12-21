<?php
/**
 * Popup « Recevoir la démo » : une démo par e-mail, en échange de l'adresse.
 *
 * - S'ouvre une seule fois par visiteur (pas avant 30 jours ensuite) : après 25 secondes,
 *   à mi-page, ou quand la souris quitte la page sur ordinateur.
 * - Tout lien vers « #duonid-demo » l'ouvre aussi.
 * - Case de consentement obligatoire, décochée. Le contact part dans la liste Brevo « Démo »,
 *   qui déclenche la séquence d'e-mails. Rien n'est gardé dans WordPress.
 * - Le navigateur retient seulement que le popup a été vu (aucune donnée personnelle).
 */

defined( 'ABSPATH' ) || exit;

function duonid_demo_prete() {
	return '' !== duonid_brevo_cle() && (int) duonid_reglage( 'brevo_liste_demo' ) > 0;
}

add_action( 'wp_enqueue_scripts', function () {
	if ( ! duonid_demo_prete() ) {
		return;
	}
	wp_enqueue_script( 'duonid-demo-popup', DUONID_SITE_URL . 'assets/demo-popup.js', array(), DUONID_SITE_VERSION, array( 'in_footer' => true, 'strategy' => 'defer' ) );
	wp_enqueue_style( 'duonid-blocs' );
} );

add_action( 'wp_footer', function () {
	if ( ! duonid_demo_prete() ) {
		return;
	}
	?>
	<dialog id="duonid-demo" class="duonid-attente duonid-demo" aria-labelledby="duonid-demo-titre">
		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>" class="duonid-attente__form">
			<button type="button" class="duonid-attente__fermer" data-fermer aria-label="<?php esc_attr_e( 'Fermer', 'duonid-site' ); ?>">×</button>
			<p id="duonid-demo-titre" class="duonid-attente__titre"><?php esc_html_e( 'Reçois la démo de DuoNid', 'duonid-site' ); ?></p>
			<p class="duonid-attente__champ"><?php esc_html_e( 'En 2 minutes, tu vois comment l’autre parent répond depuis un simple lien, sans obligation d’installer l’application.', 'duonid-site' ); ?></p>
			<input type="hidden" name="action" value="duonid_demo">
			<input type="hidden" name="t" value="<?php echo esc_attr( time() ); ?>">
			<input type="hidden" name="retour" value="<?php echo esc_attr( is_singular() ? get_permalink() : duonid_url_langue() ); ?>">
			<p class="duonid-contact__piege" aria-hidden="true"><label>Site web <input type="text" name="site" tabindex="-1" autocomplete="off"></label></p>
			<p class="duonid-attente__champ"><label for="duonid-demo-email"><?php esc_html_e( 'E-mail', 'duonid-site' ); ?></label>
				<input id="duonid-demo-email" type="email" name="email" maxlength="190" autocomplete="email" required></p>
			<p class="duonid-attente__champ"><label for="duonid-demo-prenom"><?php esc_html_e( 'Prénom (facultatif)', 'duonid-site' ); ?></label>
				<input id="duonid-demo-prenom" type="text" name="prenom" maxlength="80" autocomplete="given-name"></p>
			<p class="duonid-attente__case duonid-attente__champ"><label><input type="checkbox" name="consentement" value="1" required>
				<span><?php esc_html_e( 'J’accepte de recevoir la démo, puis quelques e-mails pour découvrir DuoNid. Désinscription à tout moment, depuis chaque e-mail.', 'duonid-site' ); ?></span></label></p>
			<div class="wp-block-button duonid-attente__champ"><button type="submit" class="wp-block-button__link wp-element-button"><?php esc_html_e( 'Recevoir la démo', 'duonid-site' ); ?></button></div>
			<p class="duonid-attente__info duonid-attente__champ"><?php esc_html_e( 'Ton e-mail et ton prénom sont transmis à notre outil d’envoi (Brevo, en France), seulement pour ces e-mails.', 'duonid-site' ); ?></p>
			<p class="duonid-attente__ok" role="status" hidden><?php esc_html_e( 'C’est parti : la démo arrive dans ta boîte mail.', 'duonid-site' ); ?></p>
			<p class="duonid-attente__erreur" role="alert" hidden><?php esc_html_e( 'L’envoi n’a pas marché. Vérifie ton e-mail, coche la case et réessaie.', 'duonid-site' ); ?></p>
		</form>
	</dialog>
	<?php
}, 41 );

function duonid_demo_traiter() {
	$in     = wp_unslash( $_POST ); // phpcs:ignore WordPress.Security.NonceVerification
	$ajax   = isset( $_SERVER['HTTP_X_DUONID'] );
	$retour = wp_validate_redirect( esc_url_raw( $in['retour'] ?? '' ), home_url( '/' ) );
	$fin    = function ( $ok ) use ( $ajax, $retour ) {
		if ( $ajax ) {
			wp_send_json( array( 'ok' => $ok ), $ok ? 200 : 400 );
		}
		wp_safe_redirect( add_query_arg( 'demo', $ok ? 'ok' : 'erreur', $retour ) );
		exit;
	};

	// Robots : champ piège rempli ou envoi en moins de 2 secondes → réponse normale, rien d'envoyé.
	if ( ! empty( $in['site'] ) || time() - (int) ( $in['t'] ?? 0 ) < 2 ) {
		$fin( true );
	}
	if ( empty( $in['consentement'] ) || ! duonid_demo_prete() || ! duonid_newsletter_limite() ) {
		$fin( false );
	}
	$email = strtolower( sanitize_email( $in['email'] ?? '' ) );
	if ( ! is_email( $email ) ) {
		$fin( false );
	}
	$fin( duonid_brevo_ajouter( $email, sanitize_text_field( $in['prenom'] ?? '' ), (int) duonid_reglage( 'brevo_liste_demo' ) ) );
}
add_action( 'admin_post_nopriv_duonid_demo', 'duonid_demo_traiter' );
add_action( 'admin_post_duonid_demo', 'duonid_demo_traiter' );
