window.BahiaHealthData=window.BahiaHealthData||{};
window.BahiaHealthData.config={
 sources:['dengue','chikungunya','zika'].map(id=>({id,name:'InfoDengue / '+id,coverage:'Notificações semanais por município',limit:'Sem óbitos; dados sujeitos a revisão.'})),
 diseases:{dengue:{label:'Dengue',color:'#278a88'},chikungunya:{label:'Chikungunya',color:'#bc7184'},zika:{label:'Zika',color:'#8474b7'}}
};