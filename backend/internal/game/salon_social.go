package game

import (
	"fmt"
	"time"
)

type SurrenderView struct {
	Required int  `json:"required"`
	Votes    int  `json:"votes"`
	Mine     bool `json:"mine"`
	Eligible bool `json:"eligible"`
}

func (r *Room) changeBots(actor int, fill bool) error {
	if r.Status != "waiting" || r.Preparation != "gathering" || actor != r.Host {
		return invalid("仅房主可在准备阶段调整电脑席位")
	}
	if !fill {
		for i := len(r.Members) - 1; i >= 0; i-- {
			if p := r.Members[i]; p != nil && p.Bot {
				r.Members[i] = nil
				return nil
			}
		}
		return invalid("没有电脑席位")
	}
	added := false
	for i, p := range r.Members {
		if p == nil {
			r.Members[i] = &Member{Seat: i, Nickname: fmt.Sprintf("电脑 %d", i+1), Bot: true, Ready: true, Alive: true}
			added = true
		}
	}
	if !added {
		return invalid("席位已满")
	}
	r.Prepare()
	return nil
}

func (r *Room) surrenderView(seat int) SurrenderView {
	var view SurrenderView
	team := r.Salon.Player(seat, "team")
	for i, p := range r.Members {
		if p == nil || p.Bot || p.Departed || r.Salon.Player(i, "alive") != true || r.Salon.Player(i, "team") != team {
			continue
		}
		view.Required++
		if r.SurrenderVotes[i] {
			view.Votes++
		}
		if i == seat {
			view.Eligible, view.Mine = true, r.SurrenderVotes[i]
		}
	}
	return view
}

func (r *Room) voteSurrender(actor int, vote *bool, now time.Time) error {
	if vote == nil || r.Status != "playing" || r.Salon == nil || !r.surrenderView(actor).Eligible {
		return invalid("当前不能参与投降表决")
	}
	if *vote {
		if r.SurrenderVotes == nil {
			r.SurrenderVotes = make(map[int]bool)
		}
		r.SurrenderVotes[actor] = true
	} else {
		delete(r.SurrenderVotes, actor)
	}
	r.syncSalon(now)
	return nil
}

func (r *Room) settleSurrender() {
	if len(r.SurrenderVotes) == 0 || r.Salon.Phase() == "over" {
		return
	}
	for seat := range r.Members {
		if !r.SurrenderVotes[seat] {
			continue
		}
		view := r.surrenderView(seat)
		if !view.Eligible {
			delete(r.SurrenderVotes, seat)
			continue
		}
		if view.Votes == view.Required {
			r.Salon.Surrender(r.Salon.Player(seat, "team").(string))
			r.SurrenderVotes = nil
			return
		}
	}
}

func (r *Room) electHost() {
	if p := r.Members[r.Host]; p != nil && !p.Bot && !p.Departed {
		return
	}
	// Prefer a connected player. If everyone is reconnecting, keep the room
	// open through the existing account-room grace period.
	fallback := -1
	for i, p := range r.Members {
		if p == nil || p.Bot || p.Departed {
			continue
		}
		if p.OfflineAt == 0 {
			r.Host = i
			return
		}
		if fallback < 0 {
			fallback = i
		}
	}
	if fallback < 0 {
		r.closeRoom()
		return
	}
	r.Host = fallback
}

func (r *Room) escapeSalon(actor int, now time.Time) error {
	if r.Status != "playing" || r.Salon == nil {
		return invalid("只能在对局中退出")
	}
	p := r.Members[actor]
	p.Departed, p.OfflineAt = true, now.UnixMilli()
	delete(r.SurrenderVotes, actor)
	r.note(p.Nickname + " 离开对局，电脑接管")
	r.electHost()
	if r.Status == "playing" {
		r.tickSalon(now)
		if r.Status == "playing" {
			r.syncSalon(now)
		}
	}
	return nil
}

func (r *Room) rematch(actor int) error {
	if actor != r.Host || r.Status != "finished" {
		return invalid("只能由房主在结算后再开一局")
	}
	for i, p := range r.Members {
		if p == nil {
			continue
		}
		if p.Departed {
			r.Members[i] = nil
			continue
		}
		p.Alive, p.HP, p.MaxHP = true, 0, 0
	}
	r.Salon, r.SurrenderVotes = nil, nil
	r.SalonWindow, r.Result, r.Status = "", "", "waiting"
	r.Turn, r.Round, r.Deadline = -1, 0, 0
	r.resetPreparation()
	return nil
}
