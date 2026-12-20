<?php
/**
 * Formulaire de contact léger : aucun message n'est stocké, il part par e-mail.
 * Protections : champ piège, délai minimum, limite d'envois par adresse IP.
 */

defined( 'ABSPATH' ) || exit;

function duonid_bloc_contact() {
	$etat = isset( $_GET['contact'] ) ? sanitize_key( $_GET['contact'] ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	ob_start();
	?>
	<div class="duonid-contact" id="contact">
		<?php if ( 'envoye' === $etat ) : ?>
			<p class="duonid-contact__ok" role="status"><?php esc_html_e( 'Merci, ton message est bien parti. On te répond par e-mail.', 'duonid-site' ); ?></p>
		<?php elseif ( 'erreur' === $etat ) : ?>
			<p class="duonid-contact__erreur" role="alert"><?php esc_html_e( 'Le message n’a pas pu partir. Vérifie ton e-mail et réessaie un peu plus tard.', 'duonid-site' ); ?></p>
		<?php endif; ?>
		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<input type="hidden" name="action" value="duonid_contact">
			<input type="hidden" name="retour" value="<?php echo esc_attr( is_singular() ? get_permalink() : duonid_url_langue() ); ?>">
			<input type="hidden" name="t" value="<?php echo esc_attr( time() ); ?>">
			<p class="duonid-contact__piege" aria-hidden="true"><label>Site web <input type="text" name="site" tabindex="-1" autocomplete="off"></label></p>
			<p><label for="duonid-prenom"><?php esc_html_e( 'Prénom', 'duonid-site' ); ?></label>
				<input id="duonid-prenom" type="text" name="prenom" maxlength="80" autocomplete="given-name" required></p>
			<p><label for="duonid-email"><?php esc_html_e( 'E-mail', 'duonid-site' ); ?></label>
				<input id="duonid-email" type="email" name="email" maxlength="190" autocomplete="email" required></p>
			<p><label for="duonid-message"><?php esc_html_e( 'Message', 'duonid-site' ); ?></label>
				<textarea id="duonid-message" name="message" rows="6" maxlength="4000" required></textarea></p>
			<p class="duonid-contact__info"><?php esc_html_e( 'Ton e-mail sert uniquement à te répondre. Le message n’est pas conservé sur le site.', 'duonid-site' ); ?></p>
			<div class="wp-block-button"><button type="submit" class="wp-block-button__link wp-element-button"><?php esc_html_e( 'Envoyer', 'duonid-site' ); ?></button></div>
		</form>
	</div>
	<?php
	return ob_get_clean();
}

function duonid_contact_traiter() {
	$in     = wp_unslash( $_POST ); // phpcs:ignore WordPress.Security.NonceVerification
	$retour = wp_validate_redirect( esc_url_raw( $in['retour'] ?? '' ), home_url( '/' ) );
	$fin    = function ( $etat ) use ( $retour ) {
		wp_safe_redirect( add_query_arg( 'contact', $etat, $retour ) . '#contact' );
		exit;
	};

	// Robots : champ piège rempli ou envoi en moins de 3 secondes → on fait comme si c'était parti.
	if ( ! empty( $in['site'] ) || time() - (int) ( $in['t'] ?? 0 ) < 3 ) {
		$fin( 'envoye' );
	}

	$ip  = sanitize_text_field( $_SERVER['REMOTE_ADDR'] ?? '' ); // phpcs:ignore WordPress.Security.ValidatedSanitizedInput
	$cle = 'duonid_contact_' . substr( hash_hmac( 'sha256', $ip, wp_salt( 'nonce' ) ), 0, 20 );
	$nb  = (int) get_transient( $cle );
	if ( $nb >= 5 ) {
		$fin( 'erreur' );
	}
	set_transient( $cle, $nb + 1, HOUR_IN_SECONDS );

	$prenom  = sanitize_text_field( $in['prenom'] ?? '' );
	$email   = sanitize_email( $in['email'] ?? '' );
	$message = sanitize_textarea_field( $in['message'] ?? '' );
	if ( ! $prenom || ! is_email( $email ) || strlen( $message ) < 5 ) {
		$fin( 'erreur' );
	}

	$dest  = duonid_reglage( 'email_contact' ) ? duonid_reglage( 'email_contact' ) : get_option( 'admin_email' );
	$sujet = sprintf( '[%s] %s', get_bloginfo( 'name' ), sprintf( __( 'Message de %s', 'duonid-site' ), $prenom ) );
	$corps = $message . "\n\n— " . $prenom . ' <' . $email . '>' . "\n" . __( 'Langue :', 'duonid-site' ) . ' ' . duonid_langue_de( url_to_postid( $retour ) ) ;
	$ok    = wp_mail( $dest, $sujet, $corps, array( 'Reply-To: ' . $prenom . ' <' . $email . '>' ) );
	$fin( $ok ? 'envoye' : 'erreur' );
}
add_action( 'admin_post_nopriv_duonid_contact', 'duonid_contact_traiter' );
add_action( 'admin_post_duonid_contact', 'duonid_contact_traiter' );
