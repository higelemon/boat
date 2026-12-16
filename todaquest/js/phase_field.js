function getActiveFieldParty() {
  var party = (typeof state !== 'undefined' && state.party) ? state.party : [];
  return party.filter(function(p) { return !p.isAbsent; });
}

function buildFieldPartySprites() {
  var layer = ensureFieldPartyLayer();
  if (!layer) return;

  var activeParty = getActiveFieldParty();
  if (activeParty.length === 0 || typeof renderRacerSpriteSvg !== 'function') return;

  layer.innerHTML = '';
  fieldState.partyNodes = [];

  var count = Math.min(6, activeParty.length);
  for (var idx = count - 1; idx >= 0; idx--) {
    var p = activeParty[idx];
    var holder = document.createElement('div');
    holder.style.position = 'absolute';
    holder.style.imageRendering = 'pixelated';
    holder.innerHTML = renderRacerSpriteSvg(p, p.gender, 'w-full h-full');
    layer.appendChild(holder);
    fieldState.partyNodes[idx] = holder;
  }
}

function updateFieldPartySpritePositions(camX, camY, zoom) {
  var activeParty = getActiveFieldParty();
  if (activeParty.length > 0 && fieldState.partyNodes.length !== Math.min(6, activeParty.length)) {
    buildFieldPartySprites();
  }

  var canvas = document.getElementById('fieldCanvas');
  var cw = canvas ? canvas.width : 800;
  var ch = canvas ? canvas.height : 448;
  var ts = fieldState.tileSize;
  var spriteWorldSize = 36;
  var spriteScreenSize = spriteWorldSize * zoom;

  var wPct = (spriteScreenSize / cw * 100).toFixed(3) + '%';
  var hPct = (spriteScreenSize / ch * 100).toFixed(3) + '%';

  for (var idx = 0; idx < fieldState.partyNodes.length; idx++) {
    var node = fieldState.partyNodes[idx];
    if (!node) continue;

    var trailIndex = Math.min(fieldState.trail.length - 1, idx * 14);
    var pos = fieldState.trail[trailIndex] || { x: fieldState.x - idx * 0.75, y: fieldState.y };

    var screenX = (pos.x * ts - spriteWorldSize * 0.5) * zoom - camX;
    var screenY = (pos.y * ts - spriteWorldSize * 0.68) * zoom - camY;

    node.style.width = wPct;
    node.style.height = hPct;
    node.style.left = (screenX / cw * 100).toFixed(3) + '%';
    node.style.top = (screenY / ch * 100).toFixed(3) + '%';
  }
}
