// Studio entry point: boots the viewport, tools and panels, then opens whatever the bench handed over.
import { hydrateIcons } from '../ui/icons.js';
import { initToast, toast } from './toast.js';
import { applyEnvironment, startLoop, resizeViewport, frameBox, requestRender } from './stage.js';
import { initTools } from './tools.js';
import { initUI } from './ui.js';
import { addShape, allBounds, docState } from './doc.js';
import { consumeHandoff, requestHandoff, loadModelPayload } from './io.js';
import { restoreStudioWorkspace, initStudioWorkspace } from './workspace.js';

async function boot() {
  hydrateIcons();
  initToast();
  applyEnvironment('studio');
  resizeViewport();
  window.addEventListener('resize', resizeViewport);
  initTools();
  initUI();
  startLoop();

  let handoff = null;
  try {
    handoff = await consumeHandoff();
    if (!handoff) handoff = await loadModelPayload(await requestHandoff());
  } catch (err) {
    console.warn('Studio could not open the handed-over model', err);
    toast('Could not open the model from the bench');
  }
  if (handoff) {
    docState.name = handoff.name.replace(/\.[^.]+$/, '') || 'Bench model';
  } else if (!(await restoreStudioWorkspace())) {
    docState.name = 'Product block';
    addShape('roundBox');
  }
  document.getElementById('studioDocName').value = docState.name;

  requestAnimationFrame(() => {
    const box = allBounds();
    if (!box.isEmpty()) frameBox(box, true);
    requestRender();
  });
  if (handoff) toast(`Opened ${handoff.name} from the bench`);
  initStudioWorkspace();
}

boot();
