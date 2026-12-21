"""Fit project-specific pairwise preferences in memory. No global user corpus."""
import numpy as np
from .schema import number, PlanError

def vector(row):
    if not isinstance(row,list) or len(row)!=10:
        raise PlanError("Ungültiges Bewertungsbeispiel.")
    return [number(v,-10000,10000,"Merkmal") for v in row]

def fit(examples):
    if not isinstance(examples,list) or len(examples)>32:
        raise PlanError("Maximal 32 lokale Vergleiche.")
    if not examples:
        return lambda features:0
    x=[]
    for row in examples:
        if not isinstance(row,list) or len(row)!=2:
            raise PlanError("Pro Vergleich zwei Varianten angeben.")
        x.append([vector(r) for r in row])
    matrix=np.asarray(x)
    scale=np.array([1.,1.,1.,1.,2.,.2,.7,.3,.2,2.])
    good,bad=matrix[:,0]/scale,matrix[:,1]/scale
    diff=good-bad
    # Regularized least squares for a pairwise ranking model.
    weight=np.linalg.solve(diff.T@diff+np.eye(10)*3,diff.sum(axis=0))
    def score(features):
        q=np.array(features)/scale
        near=np.exp(-np.linalg.norm(good[:,:3]-q[:3],axis=1))
        sim=lambda rows:np.exp(-np.linalg.norm(rows[:,3:]-q[3:],axis=1))
        return .09*np.tanh(q@weight)*max(near)+.12*np.mean(near*(sim(good)-sim(bad)))
    return score
