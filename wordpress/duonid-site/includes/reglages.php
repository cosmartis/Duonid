<?php
/**
 * Réglages de l'extension : une seule option, une page « Réglages > DuoNid ».
 *
 * Aucun domaine, prix ou identifiant n'est écrit en dur dans les pages :
 * tout passe par cette option.
 */

defined( 'ABSPATH' ) || exit;

/**
 * Valeurs par défaut. Les prix sont en entiers, dans la plus petite unité de la devise.
 */
function duonid_reglages_defaut() {
	return array(
		'app_url'          => '',
		'chemin_essai'     => '/inscription',
		'chemin_connexion' => '/connexion',
		'email_contact'    => '',
		'langue_defaut'    => 'fr',
		'langues'          => array(
			array(
				'code'    => 'fr',
				'locale'  => 'fr_FR',
				'nom'     => 'Français',
				'pays'    => 'FR',
				'publiee' => 1,
			),
		),
		'pays'             => array(
			array(
				'code'    => 'FR',
				'nom'     => 'France',
				'devise'  => 'EUR',
				'mensuel' => 700,
				'annuel'  => 6500,
			),
		),
		'essai_jours'      => 7,
		'ga4'              => '',
		'google_ads'       => '',
		'meta_pixel'       => '',
		'domaines'         => '',
		'brevo_liste'      => 0,
		'brevo_liste_demo' => 0,
	);
}

/**
 * Lit un réglage (ou tous).
 *
 * @param string|null $cle Nom du réglage.
 * @return mixed
 */
function duonid_reglage( $cle = null ) {
	static $cache = null;
	if ( null === $cache || doing_action( 'update_option_duonid_reglages' ) ) {
		$cache = wp_parse_args( (array) get_option( 'duonid_reglages', array() ), duonid_reglages_defaut() );
	}
	return null === $cle ? $cache : ( $cache[ $cle ] ?? null );
}

add_action( 'update_option_duonid_reglages', function () {
	duonid_reglage(); // recharge le cache.
} );

/**
 * Nombre de décimales d'une devise (norme ISO 4217). 2 par défaut.
 */
function duonid_decimales( $devise ) {
	$zero  = array( 'BIF', 'CLP', 'DJF', 'GNF', 'ISK', 'JPY', 'KMF', 'KRW', 'PYG', 'RWF', 'UGX', 'UYI', 'VND', 'VUV', 'XAF', 'XOF', 'XPF' );
	$trois = array( 'BHD', 'IQD', 'JOD', 'KWD', 'LYD', 'OMR', 'TND' );
	$devise = strtoupper( (string) $devise );
	if ( in_array( $devise, $zero, true ) ) {
		return 0;
	}
	if ( in_array( $devise, $trois, true ) ) {
		return 3;
	}
	return 2;
}

/**
 * Convertit « 7,00 » ou « 7.5 » en entier dans la plus petite unité.
 */
function duonid_vers_unites( $texte, $devise ) {
	$texte = str_replace( array( ' ', "\u{00a0}", "\u{202f}" ), '', (string) $texte );
	$texte = str_replace( ',', '.', $texte );
	if ( '' === $texte || ! is_numeric( $texte ) ) {
		return 0;
	}
	return (int) round( (float) $texte * ( 10 ** duonid_decimales( $devise ) ) );
}

/**
 * Affiche un montant (unités entières) selon la langue.
 */
function duonid_format_montant( $unites, $devise, $locale = null ) {
	$dec    = duonid_decimales( $devise );
	$valeur = $unites / ( 10 ** $dec );
	$locale = $locale ? $locale : duonid_locale_courante();
	if ( class_exists( 'NumberFormatter' ) ) {
		$f = new NumberFormatter( $locale, NumberFormatter::CURRENCY );
		// Pas de « ,00 » inutile quand le montant est rond.
		if ( 0 === $unites % ( 10 ** $dec ) ) {
			$f->setAttribute( NumberFormatter::FRACTION_DIGITS, 0 );
		}
		$sortie = $f->formatCurrency( $valeur, $devise );
		if ( false !== $sortie ) {
			return $sortie;
		}
	}
	$entier = 0 === $unites % ( 10 ** $dec );
	return number_format_i18n( $valeur, $entier ? 0 : $dec ) . "\u{00a0}" . $devise;
}

/* --------------------------------------------------------------------------
 * Page de réglages
 * ----------------------------------------------------------------------- */

add_action( 'admin_menu', function () {
	add_options_page( 'DuoNid', 'DuoNid', 'manage_options', 'duonid', 'duonid_page_reglages' );
} );

add_filter( 'plugin_action_links_' . plugin_basename( DUONID_SITE_FILE ), function ( $liens ) {
	array_unshift( $liens, '<a href="' . esc_url( admin_url( 'options-general.php?page=duonid' ) ) . '">' . esc_html__( 'Réglages', 'duonid-site' ) . '</a>' );
	return $liens;
} );

/**
 * Rappel dans l'administration tant que l'adresse de l'application manque.
 */
add_action( 'admin_notices', function () {
	if ( ! current_user_can( 'manage_options' ) || duonid_app_configuree() ) {
		return;
	}
	echo '<div class="notice notice-warning"><p>' . wp_kses_post(
		sprintf(
			/* translators: %s: lien vers les réglages */
			__( 'DuoNid : les boutons d’essai et « Se connecter » mènent à la page Contact tant que l’adresse de l’application (ex. https://app.duonid.com, différente de ce site) n’est pas indiquée. <a href="%s">Ouvrir les réglages</a>', 'duonid-site' ),
			esc_url( admin_url( 'options-general.php?page=duonid' ) )
		)
	) . '</p></div>';
} );

function duonid_page_reglages() {
	if ( ! current_user_can( 'manage_options' ) ) {
		return;
	}
	$r = duonid_reglage();
	$message = isset( $_GET['duonid'] ) ? sanitize_key( $_GET['duonid'] ) : ''; // phpcs:ignore WordPress.Security.NonceVerification
	$langues = $r['langues'];
	$langues[] = array( 'code' => '', 'locale' => '', 'nom' => '', 'pays' => '', 'publiee' => 0 );
	$pays = $r['pays'];
	$pays[] = array( 'code' => '', 'nom' => '', 'devise' => '', 'mensuel' => '', 'annuel' => '' );
	?>
	<div class="wrap">
		<h1>DuoNid</h1>
		<?php if ( 'ok' === $message ) : ?>
			<div class="notice notice-success"><p><?php esc_html_e( 'Réglages enregistrés.', 'duonid-site' ); ?></p></div>
		<?php elseif ( 'installe' === $message ) : ?>
			<div class="notice notice-success"><p><?php esc_html_e( 'Pages créées. Elles sont visibles dans Pages.', 'duonid-site' ); ?></p></div>
		<?php endif; ?>

		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<input type="hidden" name="action" value="duonid_reglages">
			<?php wp_nonce_field( 'duonid_reglages' ); ?>

			<h2><?php esc_html_e( 'Application', 'duonid-site' ); ?></h2>
			<table class="form-table" role="presentation">
				<tr><th><label for="app_url"><?php esc_html_e( 'Adresse de l’application', 'duonid-site' ); ?></label></th>
					<td><input type="url" class="regular-text" id="app_url" name="app_url" value="<?php echo esc_attr( $r['app_url'] ); ?>" placeholder="https://app.exemple.com">
					<p class="description"><?php esc_html_e( 'Les boutons d’essai et « Se connecter » y mènent.', 'duonid-site' ); ?></p></td></tr>
				<tr><th><label for="chemin_essai"><?php esc_html_e( 'Page d’inscription', 'duonid-site' ); ?></label></th>
					<td><input type="text" id="chemin_essai" name="chemin_essai" value="<?php echo esc_attr( $r['chemin_essai'] ); ?>"></td></tr>
				<tr><th><label for="chemin_connexion"><?php esc_html_e( 'Page de connexion', 'duonid-site' ); ?></label></th>
					<td><input type="text" id="chemin_connexion" name="chemin_connexion" value="<?php echo esc_attr( $r['chemin_connexion'] ); ?>"></td></tr>
				<tr><th><label for="essai_jours"><?php esc_html_e( 'Jours d’essai gratuit', 'duonid-site' ); ?></label></th>
					<td><input type="number" min="0" max="90" id="essai_jours" name="essai_jours" value="<?php echo esc_attr( $r['essai_jours'] ); ?>"></td></tr>
				<tr><th><label for="email_contact"><?php esc_html_e( 'E-mail qui reçoit le formulaire de contact', 'duonid-site' ); ?></label></th>
					<td><input type="email" class="regular-text" id="email_contact" name="email_contact" value="<?php echo esc_attr( $r['email_contact'] ); ?>" placeholder="<?php echo esc_attr( get_option( 'admin_email' ) ); ?>"></td></tr>
			</table>

			<h2><?php esc_html_e( 'Langues', 'duonid-site' ); ?></h2>
			<p><?php esc_html_e( 'Chaque langue a son adresse (/fr/, /en/…). Coche « Publiée » seulement quand les textes ont été relus par un natif.', 'duonid-site' ); ?></p>
			<table class="widefat striped" style="max-width:820px">
				<thead><tr><th><?php esc_html_e( 'Code (adresse)', 'duonid-site' ); ?></th><th><?php esc_html_e( 'Locale WordPress', 'duonid-site' ); ?></th><th><?php esc_html_e( 'Nom affiché', 'duonid-site' ); ?></th><th><?php esc_html_e( 'Pays des prix par défaut', 'duonid-site' ); ?></th><th><?php esc_html_e( 'Publiée', 'duonid-site' ); ?></th><th><?php esc_html_e( 'Par défaut', 'duonid-site' ); ?></th></tr></thead>
				<tbody>
				<?php foreach ( $langues as $i => $l ) : ?>
					<tr>
						<td><input type="text" size="3" maxlength="5" name="langues[<?php echo (int) $i; ?>][code]" value="<?php echo esc_attr( $l['code'] ); ?>" placeholder="en"></td>
						<td><input type="text" size="6" name="langues[<?php echo (int) $i; ?>][locale]" value="<?php echo esc_attr( $l['locale'] ); ?>" placeholder="en_GB"></td>
						<td><input type="text" size="12" name="langues[<?php echo (int) $i; ?>][nom]" value="<?php echo esc_attr( $l['nom'] ); ?>" placeholder="English"></td>
						<td><input type="text" size="3" maxlength="2" name="langues[<?php echo (int) $i; ?>][pays]" value="<?php echo esc_attr( $l['pays'] ); ?>" placeholder="GB"></td>
						<td><input type="checkbox" name="langues[<?php echo (int) $i; ?>][publiee]" value="1" <?php checked( ! empty( $l['publiee'] ) ); ?>></td>
						<td><input type="radio" name="langue_defaut" value="<?php echo esc_attr( $l['code'] ); ?>" <?php checked( $l['code'] && $l['code'] === $r['langue_defaut'] ); ?> <?php disabled( '' === $l['code'] ); ?>></td>
					</tr>
				<?php endforeach; ?>
				</tbody>
			</table>
			<p class="description"><?php esc_html_e( 'Pour ajouter une langue, remplis la ligne vide puis enregistre. Pour en retirer une, vide son code.', 'duonid-site' ); ?></p>

			<h2><?php esc_html_e( 'Prix par pays', 'duonid-site' ); ?></h2>
			<p><?php esc_html_e( 'Chaque pays a ses propres prix, jamais une conversion automatique. Le visiteur peut changer de pays à la main.', 'duonid-site' ); ?></p>
			<table class="widefat striped" style="max-width:820px">
				<thead><tr><th><?php esc_html_e( 'Pays (code)', 'duonid-site' ); ?></th><th><?php esc_html_e( 'Nom affiché', 'duonid-site' ); ?></th><th><?php esc_html_e( 'Devise', 'duonid-site' ); ?></th><th><?php esc_html_e( 'Prix mensuel par famille', 'duonid-site' ); ?></th><th><?php esc_html_e( 'Prix annuel par famille', 'duonid-site' ); ?></th></tr></thead>
				<tbody>
				<?php foreach ( $pays as $i => $p ) :
					$dec = duonid_decimales( $p['devise'] );
					$m   = '' === $p['mensuel'] ? '' : number_format( $p['mensuel'] / ( 10 ** $dec ), $dec, ',', '' );
					$a   = '' === $p['annuel'] ? '' : number_format( $p['annuel'] / ( 10 ** $dec ), $dec, ',', '' );
					?>
					<tr>
						<td><input type="text" size="3" maxlength="2" name="pays[<?php echo (int) $i; ?>][code]" value="<?php echo esc_attr( $p['code'] ); ?>" placeholder="BE"></td>
						<td><input type="text" size="12" name="pays[<?php echo (int) $i; ?>][nom]" value="<?php echo esc_attr( $p['nom'] ); ?>" placeholder="Belgique"></td>
						<td><input type="text" size="4" maxlength="3" name="pays[<?php echo (int) $i; ?>][devise]" value="<?php echo esc_attr( $p['devise'] ); ?>" placeholder="EUR"></td>
						<td><input type="text" size="7" name="pays[<?php echo (int) $i; ?>][mensuel]" value="<?php echo esc_attr( $m ); ?>"></td>
						<td><input type="text" size="7" name="pays[<?php echo (int) $i; ?>][annuel]" value="<?php echo esc_attr( $a ); ?>"></td>
					</tr>
				<?php endforeach; ?>
				</tbody>
			</table>

			<h2><?php esc_html_e( 'Mesure et publicité (chargées seulement après consentement)', 'duonid-site' ); ?></h2>
			<table class="form-table" role="presentation">
				<tr><th><label for="ga4"><?php esc_html_e( 'Google Analytics 4 (G-…)', 'duonid-site' ); ?></label></th>
					<td><input type="text" id="ga4" name="ga4" value="<?php echo esc_attr( $r['ga4'] ); ?>" placeholder="G-XXXXXXX"></td></tr>
				<tr><th><label for="google_ads"><?php esc_html_e( 'Google Ads (AW-…)', 'duonid-site' ); ?></label></th>
					<td><input type="text" id="google_ads" name="google_ads" value="<?php echo esc_attr( $r['google_ads'] ); ?>" placeholder="AW-XXXXXXX"></td></tr>
				<tr><th><label for="meta_pixel"><?php esc_html_e( 'Pixel Meta (numéro)', 'duonid-site' ); ?></label></th>
					<td><input type="text" id="meta_pixel" name="meta_pixel" value="<?php echo esc_attr( $r['meta_pixel'] ); ?>"></td></tr>
			</table>

			<h2><?php esc_html_e( 'Newsletter (Brevo)', 'duonid-site' ); ?></h2>
			<p><?php esc_html_e( 'Les inscrits du site vont directement dans la liste Brevo. Le formulaire du pied de page s’affiche dès que les deux champs sont remplis.', 'duonid-site' ); ?></p>
			<table class="form-table" role="presentation">
				<tr><th><label for="brevo_cle"><?php esc_html_e( 'Clé API Brevo', 'duonid-site' ); ?></label></th>
					<td><?php if ( defined( 'DUONID_BREVO_API_KEY' ) && DUONID_BREVO_API_KEY ) : ?>
						<p><?php esc_html_e( 'Réglée dans wp-config.php.', 'duonid-site' ); ?></p>
					<?php else : ?>
						<input type="password" class="regular-text" id="brevo_cle" name="brevo_cle" value="" autocomplete="new-password" placeholder="<?php echo esc_attr( get_option( 'duonid_brevo_cle' ) ? __( 'Enregistrée (laisse vide pour la garder)', 'duonid-site' ) : 'xkeysib-…' ); ?>">
						<?php if ( get_option( 'duonid_brevo_cle' ) ) : ?>
							<label><input type="checkbox" name="brevo_cle_effacer" value="1"> <?php esc_html_e( 'Effacer la clé', 'duonid-site' ); ?></label>
						<?php endif; ?>
						<p class="description"><?php esc_html_e( 'Dans Brevo : ton nom en haut à droite › SMTP et API › Clés API › Générer une nouvelle clé. Elle n’est jamais réaffichée ici.', 'duonid-site' ); ?></p>
					<?php endif; ?></td></tr>
				<tr><th><label for="brevo_liste"><?php esc_html_e( 'Numéro de la liste', 'duonid-site' ); ?></label></th>
					<td><input type="number" min="0" id="brevo_liste" name="brevo_liste" value="<?php echo esc_attr( $r['brevo_liste'] ? $r['brevo_liste'] : '' ); ?>">
					<p class="description"><?php esc_html_e( 'Dans Brevo : Contacts › Listes, colonne « ID » de la liste newsletter.', 'duonid-site' ); ?></p></td></tr>
				<tr><th><label for="brevo_liste_demo"><?php esc_html_e( 'Numéro de la liste Démo', 'duonid-site' ); ?></label></th>
					<td><input type="number" min="0" id="brevo_liste_demo" name="brevo_liste_demo" value="<?php echo esc_attr( $r['brevo_liste_demo'] ? $r['brevo_liste_demo'] : '' ); ?>">
					<p class="description"><?php esc_html_e( 'Active le popup « Recevoir la démo » (une fois par visiteur). Laisse vide pour le couper.', 'duonid-site' ); ?></p></td></tr>
			</table>

			<h2><?php esc_html_e( 'Autres domaines', 'duonid-site' ); ?></h2>
			<p><?php esc_html_e( 'Un domaine par ligne, suivi de la langue : il redirige vers cette langue du site principal. Exemple : exemple.fr = fr', 'duonid-site' ); ?></p>
			<textarea name="domaines" rows="3" cols="50"><?php echo esc_textarea( $r['domaines'] ); ?></textarea>

			<?php submit_button( __( 'Enregistrer', 'duonid-site' ) ); ?>
		</form>

		<hr>
		<h2><?php esc_html_e( 'Installer les pages', 'duonid-site' ); ?></h2>
		<p><?php esc_html_e( 'Crée les pages de la langue choisie (Accueil, Comment ça marche, Prix, Questions fréquentes, Blog, Contact, page d’arrivée et pages légales), le logo et l’icône du site. Une page qui existe déjà n’est jamais écrasée.', 'duonid-site' ); ?></p>
		<form method="post" action="<?php echo esc_url( admin_url( 'admin-post.php' ) ); ?>">
			<input type="hidden" name="action" value="duonid_installer">
			<?php wp_nonce_field( 'duonid_installer' ); ?>
			<select name="langue">
				<?php foreach ( $r['langues'] as $l ) : ?>
					<option value="<?php echo esc_attr( $l['code'] ); ?>"><?php echo esc_html( $l['nom'] . ' (/' . $l['code'] . '/)' ); ?></option>
				<?php endforeach; ?>
			</select>
			<?php submit_button( __( 'Créer les pages', 'duonid-site' ), 'secondary', 'submit', false ); ?>
			<p class="description"><?php esc_html_e( 'Pour une nouvelle langue, les pages sont créées en brouillon avec le texte français, à traduire puis publier.', 'duonid-site' ); ?></p>
		</form>
	</div>
	<?php
}

add_action( 'admin_post_duonid_reglages', function () {
	if ( ! current_user_can( 'manage_options' ) ) {
		wp_die( esc_html__( 'Accès refusé.', 'duonid-site' ) );
	}
	check_admin_referer( 'duonid_reglages' );
	$in = wp_unslash( $_POST );
	$r  = duonid_reglage();

	$r['app_url']          = untrailingslashit( esc_url_raw( $in['app_url'] ?? '' ) );
	$r['chemin_essai']     = '/' . ltrim( sanitize_text_field( $in['chemin_essai'] ?? '' ), '/' );
	$r['chemin_connexion'] = '/' . ltrim( sanitize_text_field( $in['chemin_connexion'] ?? '' ), '/' );
	$r['essai_jours']      = max( 0, min( 90, (int) ( $in['essai_jours'] ?? 14 ) ) );
	$r['email_contact']    = sanitize_email( $in['email_contact'] ?? '' );
	$r['ga4']              = preg_replace( '/[^A-Z0-9-]/', '', strtoupper( $in['ga4'] ?? '' ) );
	$r['google_ads']       = preg_replace( '/[^A-Z0-9-]/', '', strtoupper( $in['google_ads'] ?? '' ) );
	$r['meta_pixel']       = preg_replace( '/[^0-9]/', '', $in['meta_pixel'] ?? '' );
	$r['domaines']         = sanitize_textarea_field( $in['domaines'] ?? '' );
	$r['brevo_liste']      = max( 0, (int) ( $in['brevo_liste'] ?? 0 ) );
	$r['brevo_liste_demo'] = max( 0, (int) ( $in['brevo_liste_demo'] ?? 0 ) );

	// Clé Brevo : option à part, jamais chargée à chaque page ni réaffichée.
	if ( ! empty( $in['brevo_cle_effacer'] ) ) {
		delete_option( 'duonid_brevo_cle' );
	} elseif ( ! empty( $in['brevo_cle'] ) ) {
		update_option( 'duonid_brevo_cle', preg_replace( '/[^A-Za-z0-9_-]/', '', $in['brevo_cle'] ), false );
	}

	$langues = array();
	foreach ( (array) ( $in['langues'] ?? array() ) as $l ) {
		$code = strtolower( preg_replace( '/[^a-zA-Z-]/', '', $l['code'] ?? '' ) );
		if ( '' === $code || isset( $langues[ $code ] ) ) {
			continue;
		}
		$langues[ $code ] = array(
			'code'    => $code,
			'locale'  => preg_replace( '/[^a-zA-Z_]/', '', $l['locale'] ?? '' ) ?: $code,
			'nom'     => sanitize_text_field( $l['nom'] ?? '' ) ?: $code,
			'pays'    => strtoupper( preg_replace( '/[^a-zA-Z]/', '', $l['pays'] ?? '' ) ),
			'publiee' => empty( $l['publiee'] ) ? 0 : 1,
		);
	}
	if ( $langues ) {
		$r['langues'] = array_values( $langues );
	}
	$defaut = sanitize_key( $in['langue_defaut'] ?? '' );
	$r['langue_defaut'] = isset( $langues[ $defaut ] ) ? $defaut : $r['langues'][0]['code'];

	$pays = array();
	foreach ( (array) ( $in['pays'] ?? array() ) as $p ) {
		$code   = strtoupper( preg_replace( '/[^a-zA-Z]/', '', $p['code'] ?? '' ) );
		$devise = strtoupper( preg_replace( '/[^a-zA-Z]/', '', $p['devise'] ?? '' ) );
		if ( 2 !== strlen( $code ) || 3 !== strlen( $devise ) ) {
			continue;
		}
		$pays[ $code ] = array(
			'code'    => $code,
			'nom'     => sanitize_text_field( $p['nom'] ?? '' ) ?: $code,
			'devise'  => $devise,
			'mensuel' => duonid_vers_unites( $p['mensuel'] ?? '', $devise ),
			'annuel'  => duonid_vers_unites( $p['annuel'] ?? '', $devise ),
		);
	}
	if ( $pays ) {
		$r['pays'] = array_values( $pays );
	}

	update_option( 'duonid_reglages', $r );
	flush_rewrite_rules();
	wp_safe_redirect( admin_url( 'options-general.php?page=duonid&duonid=ok' ) );
	exit;
} );
