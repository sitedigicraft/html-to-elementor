<?php
/**
 * Put a converted design into WordPress, safely. Run with WP-CLI from the WordPress folder:
 *   wp eval-file publish.php build/template.json --user=1                         new draft page
 *   wp eval-file publish.php build/template.json page=42 --user=1                 replace page 42 (backed up first)
 *   wp eval-file publish.php build/template.json dry-run --user=1                 only check the data
 *   wp eval-file publish.php restore=42 [backup=<file>] --user=1                  undo
 *   wp eval-file publish.php snapshot=42 out=build/page.html --user=1             save a draft's HTML, to compare without publishing
 * Options: title="Home"  template=elementor_canvas|elementor_header_footer|default  backups=<dir>
 */
if ( ! defined( 'ABSPATH' ) ) { exit; }
$h2e = [ 'file' => '', 'title' => '', 'page' => 0, 'template' => '', 'restore' => 0, 'snapshot' => 0, 'out' => 'snapshot.html', 'backup' => '', 'backups' => getcwd() . '/h2e-backups' ]; $h2e_dry = false;
foreach ( $args as $a ) { if ( 'dry-run' === $a ) { $h2e_dry = true; } elseif ( preg_match( '/^(title|page|template|restore|snapshot|out|backup|backups)=(.*)$/s', $a, $m ) ) { $h2e[ $m[1] ] = $m[2]; } else { $h2e['file'] = $a; } }
if ( ! did_action( 'elementor/loaded' ) ) { WP_CLI::error( 'Elementor is not active on this site.' ); }
if ( ! current_user_can( 'unfiltered_html' ) ) { WP_CLI::error( 'Run with --user=<an administrator>. Otherwise WordPress strips SVG icons and the Design extras CSS.' ); }
$h2e_keys = [ '_elementor_data', '_elementor_edit_mode', '_elementor_template_type', '_elementor_version', '_elementor_page_settings', '_wp_page_template' ];
$h2e_plugin = \Elementor\Plugin::$instance;
$h2e_flush = function ( $id ) use ( $h2e_plugin ) { delete_post_meta( $id, '_elementor_css' ); delete_post_meta( $id, '_elementor_element_cache' ); delete_post_meta( $id, '_elementor_page_assets' ); \Elementor\Core\Files\CSS\Post::create( $id )->update(); clean_post_cache( $id ); };

if ( $h2e['restore'] ) {
	$id = (int) $h2e['restore']; $files = glob( $h2e['backups'] . "/page-$id-*.json" ); sort( $files ); $f = $h2e['backup'] ?: end( $files );
	if ( ! $f || ! is_readable( $f ) ) { WP_CLI::error( "No backup found for page $id in {$h2e['backups']}" ); }
	$b = json_decode( file_get_contents( $f ), true ); if ( (int) ( $b['id'] ?? 0 ) !== $id ) { WP_CLI::error( 'That backup belongs to another page.' ); }
	foreach ( $h2e_keys as $k ) { null === $b['meta'][ $k ] ? delete_post_meta( $id, $k ) : update_post_meta( $id, $k, wp_slash( $b['meta'][ $k ] ) ); }
	wp_update_post( wp_slash( [ 'ID' => $id, 'post_content' => $b['content'], 'post_title' => $b['title'], 'post_status' => $b['status'] ] ) ); $h2e_flush( $id ); WP_CLI::success( "Page $id restored from $f" ); return;
}
if ( $h2e['snapshot'] ) {
	$id = (int) $h2e['snapshot']; query_posts( [ 'page_id' => $id, 'post_status' => 'any', 'post_type' => 'page' ] ); if ( ! have_posts() ) { WP_CLI::error( "Page $id does not exist." ); }
	$GLOBALS['wp_the_query'] = $GLOBALS['wp_query']; $GLOBALS['post'] = get_post( $id ); setup_postdata( $GLOBALS['post'] ); show_admin_bar( false ); remove_action( 'template_redirect', 'redirect_canonical' ); ob_start(); do_action( 'template_redirect' ); $t = apply_filters( 'template_include', get_page_template() ?: get_index_template() ); include $t; $html = ob_get_clean();
	if ( strlen( $html ) < 500 || ! file_put_contents( $h2e['out'], $html ) ) { WP_CLI::error( 'Could not save the snapshot.' ); } WP_CLI::success( "Snapshot of page $id: {$h2e['out']}" ); return;
}
$doc = json_decode( (string) @file_get_contents( $h2e['file'] ), true ); if ( empty( $doc['content'] ) ) { WP_CLI::error( 'Not a converted template: ' . $h2e['file'] ); }

// 1. Check every setting against the controls of the Elementor version installed here.
if ( method_exists( '\Elementor\Core\Frontend\Performance', 'set_use_style_controls' ) ) { \Elementor\Core\Frontend\Performance::set_use_style_controls( true ); }
$schema = []; $problems = []; $seen = []; $count = 0;
$controls = function ( $type ) use ( &$schema, $h2e_plugin ) { if ( isset( $schema[ $type ] ) ) { return $schema[ $type ]; }
	if ( 'container' === $type ) { $o = $h2e_plugin->elements_manager->create_element_instance( [ 'id' => 'h2e0000', 'elType' => 'container', 'settings' => [], 'elements' => [] ] ); } else { $o = $h2e_plugin->widgets_manager->get_widget_types( $type ); }
	return $schema[ $type ] = $o ? $o->get_controls() : false; };
$walk = function ( $els ) use ( &$walk, $controls, &$problems, &$seen, &$count ) { foreach ( $els as $e ) { $count++; $t = 'container' === $e['elType'] ? 'container' : $e['widgetType'];
	if ( isset( $seen[ $e['id'] ] ) ) { $problems[] = "duplicate id {$e['id']}"; } $seen[ $e['id'] ] = 1; $c = $controls( $t ); if ( ! $c ) { $problems[] = "widget '$t' does not exist on this site"; continue; }
	foreach ( $e['settings'] as $k => $v ) { $base = preg_replace( '/_(tablet|mobile)$/', '', $k ); $def = $c[ $k ] ?? $c[ $base ] ?? null; if ( '_title' === $k ) { continue; } if ( ! $def ) { $problems["$t.$k"] = "$t has no setting '$k'"; continue; }
		if ( in_array( $def['type'], [ 'select', 'choose' ], true ) && ! empty( $def['options'] ) && is_string( $v ) && '' !== $v && empty( $def['groups'] ) && ! isset( $def['options'][ $v ] ) ) { $problems["$t.$k=$v"] = "$t.$k does not accept '$v'"; } }
	$walk( $e['elements'] ); } };
$walk( $doc['content'] );
if ( $problems ) { WP_CLI::warning( count( $problems ) . ' setting(s) this Elementor version does not know:' ); foreach ( array_slice( $problems, 0, 25 ) as $p ) { WP_CLI::line( "  - $p" ); } } else { WP_CLI::line( "Checked $count elements against Elementor " . ELEMENTOR_VERSION . ': every setting is valid.' ); }
if ( $h2e_dry ) { return; }

// 2. Back up before replacing anything.
$id = (int) $h2e['page']; $title = $h2e['title'] ?: $doc['title'];
if ( $id ) { $post = get_post( $id ); if ( ! $post ) { WP_CLI::error( "Page $id does not exist." ); } wp_mkdir_p( $h2e['backups'] ); $meta = []; foreach ( $h2e_keys as $k ) { $meta[ $k ] = metadata_exists( 'post', $id, $k ) ? get_post_meta( $id, $k, true ) : null; }
	$f = $h2e['backups'] . "/page-$id-" . gmdate( 'Ymd-His' ) . '.json'; if ( ! file_put_contents( $f, wp_json_encode( [ 'id' => $id, 'title' => $post->post_title, 'status' => $post->post_status, 'content' => $post->post_content, 'meta' => $meta ] ) ) ) { WP_CLI::error( "Cannot write the backup to $f, so nothing was changed." ); } WP_CLI::line( "Backup: $f" );
} else { $id = wp_insert_post( [ 'post_type' => 'page', 'post_status' => 'draft', 'post_title' => $title ], true ); if ( is_wp_error( $id ) ) { WP_CLI::error( $id ); } }

// 3. Copy the design's images into the Media Library (once each) and point the page at them.
require_once ABSPATH . 'wp-admin/includes/file.php'; require_once ABSPATH . 'wp-admin/includes/media.php'; require_once ABSPATH . 'wp-admin/includes/image.php';
$map = []; $missing = [];
$side = function ( $url, $alt = '' ) use ( &$map, &$missing, $id ) { if ( ! $url || 0 === strpos( $url, 'data:' ) ) { return null; } if ( array_key_exists( $url, $map ) ) { return $map[ $url ]; }
	$local = 0 === strpos( $url, 'file://' ) ? rawurldecode( preg_replace( '/[?#].*$/', '', substr( $url, 7 ) ) ) : ''; $name = sanitize_file_name( rawurldecode( basename( parse_url( $url, PHP_URL_PATH ) ) ) ); $hash = md5( $local ? (string) @md5_file( $local ) : $url );
	$old = get_posts( [ 'post_type' => 'attachment', 'post_status' => 'inherit', 'meta_key' => '_h2e_source', 'meta_value' => $hash, 'fields' => 'ids', 'numberposts' => 1 ] ); if ( $old ) { return $map[ $url ] = [ 'id' => $old[0], 'url' => wp_get_attachment_url( $old[0] ) ]; }
	if ( $local ) { $tmp = wp_tempnam( $name ); if ( ! is_readable( $local ) || ! copy( $local, $tmp ) ) { $missing[] = $url; return $map[ $url ] = null; } } else { $tmp = download_url( $url, 30 ); if ( is_wp_error( $tmp ) ) { $missing[] = $url . ' (' . $tmp->get_error_message() . ')'; return $map[ $url ] = null; } }
	if ( ! preg_match( '/\.(jpe?g|png|gif|webp|avif|svg)$/i', $name ) ) { $ext = [ 'image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp', 'image/gif' => 'gif', 'image/avif' => 'avif' ][ (string) wp_get_image_mime( $tmp ) ] ?? ''; $name .= $ext ? ".$ext" : ''; }
	$att = media_handle_sideload( [ 'name' => $name, 'tmp_name' => $tmp ], $id, $alt ?: null ); if ( is_wp_error( $att ) ) { @unlink( $tmp ); $missing[] = $url . ' (' . $att->get_error_message() . ')'; return $map[ $url ] = null; }
	update_post_meta( $att, '_h2e_source', $hash ); if ( $alt ) { update_post_meta( $att, '_wp_attachment_image_alt', $alt ); } return $map[ $url ] = [ 'id' => $att, 'url' => wp_get_attachment_url( $att ) ]; };
$img = function ( &$els ) use ( &$img, $side ) { foreach ( $els as &$e ) { foreach ( [ 'image', 'background_image', '_background_image' ] as $k ) { if ( ! empty( $e['settings'][ $k ]['url'] ) ) { $r = $side( $e['settings'][ $k ]['url'], $e['settings'][ $k ]['alt'] ?? '' ); if ( $r ) { $e['settings'][ $k ] = array_merge( $e['settings'][ $k ], $r ); } } }
	if ( ! empty( $e['settings']['html'] ) ) { $e['settings']['html'] = preg_replace_callback( '/((?:url\(["\']?)|(?:\ssrc="))((?:https?|file):[^"\')]+)/', function ( $m ) use ( $side ) { if ( ! preg_match( '/\.(jpe?g|png|gif|webp|avif|svg)([?#]|$)/i', $m[2] ) ) { return $m[0]; } $r = $side( $m[2] ); return $m[1] . ( $r ? $r['url'] : $m[2] ); }, $e['settings']['html'] ); } $img( $e['elements'] ); } };
$img( $doc['content'] );

// 4. Save through Elementor's own document API, so revisions and generated CSS stay correct.
update_post_meta( $id, '_elementor_edit_mode', 'builder' ); update_post_meta( $id, '_elementor_template_type', 'wp-page' );
$d = $h2e_plugin->documents->get( $id, false ); $tpl = $h2e['template'] ?: ( $doc['page_settings']['template'] ?? 'elementor_canvas' );
$ok = $d->save( [ 'elements' => $doc['content'], 'settings' => [ 'post_title' => $title, 'post_status' => get_post_status( $id ), 'template' => $tpl, 'hide_title' => 'yes' ] ] );
if ( ! $ok ) { WP_CLI::error( 'Elementor refused to save the page.' . ( $h2e['page'] ? ' Run restore=' . $id . ' to undo.' : '' ) ); } update_post_meta( $id, '_wp_page_template', $tpl ); $h2e_flush( $id );
foreach ( $missing as $x ) { WP_CLI::warning( "Image not imported: $x" ); }
WP_CLI::line( count( array_filter( $map ) ) . ' image(s) in the Media Library.' ); WP_CLI::line( 'Edit: ' . admin_url( "post.php?post=$id&action=elementor" ) ); WP_CLI::line( 'View: ' . ( 'publish' === get_post_status( $id ) ? get_permalink( $id ) : get_preview_post_link( $id ) ) ); WP_CLI::success( "Page $id saved (" . get_post_status( $id ) . ').' );
