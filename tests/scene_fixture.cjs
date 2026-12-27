// Input in CAD millimetres. Use the actual array and solid constructors.
const mesh = require('../services/vectoplan-cad/static/cad/js/studio_mesh.js');
const cad = require('../services/vectoplan-cad/static/cad/js/studio_design.js');
const array = require('../services/vectoplan-cad/static/cad/js/model_array.js');
const body = {...cad.defaults, center_mm: [0,0], role:'body', label:'Test', building_outline:false};
function radial() {
  const ring = [[-1,-1],[1,-1],[1,1],[-1,1]];
  const levels = [0,320].map(y => ring.map(([x,z]) => [x * 100, y, z * 1925]));
  const src = array.source(mesh.fromLevels(levels), 2690);
  const settings = {...array.defaults(src), master: src.size.slice(), separate: {}, op: 'radial', count: 4};
  return array.build([src], settings).members.map(({result,frame,index}) => ({
    ...body, height_mm: 320, preview_base_mm: 2690,
    mesh_mm: mesh.map(result, p => mesh.sub(p, [0,2690,0])),
    array_member: {group: 'design_beam0', frame, index, linked: true,
                   ...(index === 0 ? {layout: array.layout(settings)} : {})}
  }));
}

function cube(x) {
  const m = {...body, center_mm:[x,-2500], width_mm:1000, depth_mm:1000, height_mm:1000};
  return {...m,mesh_mm:mesh.fromLevels(cad.levels(cad.geometry(m).points_mm,m))};
}

function project() {
  const outline = {points:[[0,0],[6000,0],[6000,4000],[0,4000]],holes:[]};
  const automatic = {
    schema:'vp-floor/1',measureVersion:1,outline,
    hall:{...outline,area:24,floorFaces:[outline]},units:[],cores:[],doors:[],
    walls:[{a:[0,0],b:[6000,0],outside:true}],
    windows:[{a:[1300,0],b:[2500,0],wall:0,kind:'window',sill:850,height:1300,owner:'Manuell',autoHead:false}],
    options:{kind:'office',count:1,rise:3000,slab:200,wall:300,inner:115,sill:850,height:1300,
             color:'#dddbcf',mix:[],pins:[],buildup:170},
    metrics:{net:0,hall:24,cost:50000},score:91,features:[0,1],buildingMetrics:{glass:1.56},
    programReport:{stage:'roomStudies'},annotations:[{text:'Manuell'}],
  };
  const host = {...body,role:'building',height_mm:3200,preview_base_mm:125,
    center_mm:[-6000,-4000],free_points_mm:outline.points.map(([x,z])=>[x-9000,z-6000]),
    storeys:{count:1,rise:3000,kind:'office',levelIds:['og'],baseThicknessMm:320},automatic};
  const face = {...body,role:'area',mesh_mm:{
    vertices:[[-4000,0,500],[-2000,0,500],[-2000,2000,500],[-4000,2000,500]],faces:[[0,1,2,3]]
  }};
  const row = (id,body,storey='eg')=>({id,body,storey,group:'',name:'Gebäude'});
  return {format:'vectoplan-cad-model/1',planScale:[1,-1],section:false,cuts:[['og',1100]],
    linework:[],sceneLinks:[],emptyGroups:[],lockedGroups:[],
    building:{activeStoreyId:'og',storeys:[
      {id:'eg',name:'EG',heightMm:3000,elevationMm:0,floorBuildUpMm:170},
      {id:'og',name:'OG',heightMm:3000,elevationMm:3400,floorBuildUpMm:170}]},
    bodies:[{...row('import-17',host,'og'),transform:{rotation:90,translateX:-50,translateY:75}},
      row('design_face',face),row('design_cube',cube(-3000)),row('design_other',cube(-2500)),
      ...radial().map((b,i)=>row('design_beam'+i,b,'og'))]};
}
module.exports={radial, project};
