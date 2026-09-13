from flask import Flask, render_template, request
from routes.map import _fallback_context

app = Flask(__name__, template_folder='/service/templates', static_folder='/service/static')

@app.get('/')
def preview():
    context = _fallback_context()
    token = 'pk.browser-test-not-a-real-token' if request.args.get('token') else ''
    context.update(
        server_error=False, server_error_msg='', server_error_detail='',
        dataset_api_enabled=False, editor_enabled=False, dataset_export_enabled=False,
        mapbox_token=token, mapbox_token_present=bool(token),
        style_token_mismatch=not bool(token),
        ui=dict(show_toolbar=True, show_dataset_button=False, show_editor_button=False),
    )
    return render_template('map.html', **context)

app.run(host='0.0.0.0', port=8090)
